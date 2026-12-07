/* Meal Planner: the week planner (PLAN-1 to PLAN-13). Pure functions; no DOM, no clock.

   ctx = { recipes (all of them), foods, pantry, settings, ratings }
   A week = { start: "YYYY-MM-DD", seed, nights: [night], notes: [text], confirmed }
     night = { date: "YYYY-MM-DD", skip: boolean, recipeId: id|null, picked: boolean, side: foodId|null }

   weekDates(start)                     -> 7 dates from start
   upcomingStart(today, shopDay)        -> the next shopping day, today included (SET-4)
   planWeek(ctx, { start, nights?, seed }) -> a filled week. Picked dinners stay as they are (PLAN-1);
        open nights are filled to keep new foods to buy low (PLAN-2), perishable dinners early (PLAN-3),
        no repeats and a protein at most 3 times (PLAN-4), weeknights within the time limit (PLAN-8),
        never against the household's rules (PLAN-9), a side when there's no vegetable (PLAN-10),
        and notes naming the rule when nights can't be filled (PLAN-11).
   reshuffle(ctx, week, seed)           -> keeps picks, refills the rest (PLAN-6's "reshuffle")
   alternatives(ctx, week, i, n=5)      -> other dinners for night i, best first, with the change in foods to buy (PLAN-6)
   swap(ctx, week, i, recipeId)         -> night i gets that dinner, counted as picked (PLAN-6)
   setPick(ctx, week, i, recipeId|null) / setSkip(week, i, on)
   describe(ctx, week)                  -> per night { recipe, reason (PLAN-5), warn, cookDouble, makesLeftovers (PLAN-7),
                                           lunch (the next day's leftovers), sideName }, plus toBuy (PLAN-13)
   foodsToBuy(ctx, week)                -> Map foodId -> [{ date, recipeId, amount, double }] for the shopping list */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./recipes.js"), require("./pantry.js"));
  else root.MP = Object.assign(root.MP || {}, factory(root.MP, root.MP));
})(typeof self !== "undefined" ? self : this, function (R, P) {
"use strict";

const MAX_PER_PROTEIN = 3;           // PLAN-4
const DOUBLE_BELOW = 6;              // PLAN-7: recipes making fewer servings are cooked double for leftovers
const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// PLAN-10: simple sides, easiest first. Frozen ones keep, so they suit any night.
const SIDES = ["frozenGreenBeans", "frozenBroccoli", "peas", "frozenCorn", "mixedVeg", "greenBeans", "broccoli", "babyCarrots", "carrot", "cucumber", "saladGreens", "spinach"];

/* ---- Dates (plain "YYYY-MM-DD" strings, worked in UTC so time zones can't shift a day) ---- */
const toUTC = d => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, m - 1, dd); };
const fromUTC = t => new Date(t).toISOString().slice(0, 10);
const addDays = (d, n) => fromUTC(toUTC(d) + n * 864e5);
const dow = d => new Date(toUTC(d)).getUTCDay();
const dayName = d => DAY[dow(d)];
const isWeeknight = d => { const w = dow(d); return w >= 1 && w <= 5; };
const weekDates = start => Array.from({ length: 7 }, (_, i) => addDays(start, i));
function upcomingStart(today, shopDay) {
  const diff = (shopDay - dow(today) + 7) % 7;
  return addDays(today, diff);
}

/* ---- Seeded random numbers, so a plan can be repeated in tests and varied on reshuffle ---- */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---- What a recipe needs and what the household has ---- */
function makeKit(ctx) {
  const byId = new Map(ctx.recipes.map(r => [r.id, r]));
  const have = new Set(ctx.pantry.filter(i => i.status === "have").map(i => i.foodId));
  const inFreezer = new Set(ctx.pantry.filter(i => P.spotOf(i, ctx.foods) === "freezer").map(i => i.foodId));
  const safetyCache = new Map();
  const safety = r => { if (!safetyCache.has(r.id)) safetyCache.set(r.id, R.safety(r, ctx.foods, ctx.settings)); return safetyCache.get(r.id); };
  const needCache = new Map();
  // Foods a recipe needs: every ingredient except optional ones.
  const needs = r => {
    if (!needCache.has(r.id)) needCache.set(r.id, [...new Set(r.ingredients.filter(i => !i.optional).map(i => i.foodId))]);
    return needCache.get(r.id);
  };
  const perishable = id => { const f = ctx.foods.byId(id); return !!(f && f.perishable && !inFreezer.has(id)); };
  const perishScore = r => needs(r).filter(perishable).length;
  const usable = r => { const s = safety(r); return !s.blocked && !s.noSafePrep; };
  const rating = r => R.ratingOf(ctx.ratings, r.id);
  const quick = r => r.minutes <= (ctx.settings.weeknightMax || 45);
  const fits = (r, date) => !isWeeknight(date) || quick(r);
  return { byId, have, safety, needs, perishable, perishScore, usable, rating, fits, quick };
}

// Everything the chosen dinners need (and their sides), with how many dinners need each.
function needMap(kit, recipes, sides = []) {
  const m = new Map();
  for (const r of recipes) for (const id of kit.needs(r)) m.set(id, (m.get(id) || 0) + 1);
  for (const s of sides) if (s) m.set(s, (m.get(s) || 0) + 1);
  return m;
}
const countToBuy = (kit, m) => [...m.keys()].filter(id => !kit.have.has(id)).length;

// PLAN-2: a higher score is better. New foods to buy cost the most; then using what's at home
// (perishable first), reusing foods other dinners need, sharing a protein pack; favorites lean in.
function score(kit, r, chosen, rand) {
  const need = needMap(kit, chosen);
  const proteins = new Set(chosen.map(c => c.protein));
  let s = 0;
  for (const id of kit.needs(r)) {
    if (kit.have.has(id)) s += kit.perishable(id) ? 5 : 3;
    else if (need.has(id)) s += 3;
    else s -= 8;
  }
  if (proteins.has(r.protein)) s += 4;
  if (kit.rating(r) === "fav") s += 6;
  // The random part is worth one to two new foods, so a reshuffle gives a different week without
  // giving up much overlap.
  return s + rand() * 14;
}

const kindCount = (recipes, kind) => recipes.filter(r => r.kind === kind).length;

// PLAN-10: a simple side for a dinner with no vegetable: one at home first, then one already
// needed this week, then the first allowed one.
// Never a food the household avoids, nor one a child is too young for (PLAN-9).
const youngFor = (f, settings) => f.hazard === "avoid" && (settings.children || []).some(c => c.age < (f.avoidAge || 4));
function pickSide(ctx, kit, chosen, taken) {
  const ok = SIDES.filter(id => { const f = ctx.foods.byId(id); return f && !P.blockedBy(f, ctx.settings) && !youngFor(f, ctx.settings); });
  const need = needMap(kit, chosen, taken);
  return ok.find(id => kit.have.has(id)) || ok.find(id => need.has(id)) || ok[0] || null;
}

// Why nights couldn't be filled, naming the rules (PLAN-11).
function blockedNote(ctx, kit, open, filled) {
  const all = ctx.recipes;
  const rules = all.filter(r => kit.safety(r).blocked).length;
  const toddler = all.filter(r => !kit.safety(r).blocked && kit.safety(r).noSafePrep).length;
  const noPlan = all.filter(r => kit.usable(r) && kit.rating(r) === "no").length;
  const slow = all.filter(r => kit.usable(r) && kit.rating(r) !== "no" && r.minutes > (ctx.settings.weeknightMax || 45)).length;
  const why = [];
  if (rules) why.push(`${rules} break your allergies, diet or foods to avoid`);
  if (toddler) why.push(`${toddler} aren't safe for your youngest`);
  if (noPlan) why.push(`${noPlan} are marked Don't plan`);
  if (slow) why.push(`${slow} take more than ${ctx.settings.weeknightMax || 45} minutes, too long for a weeknight`);
  why.push(`a protein can appear at most ${MAX_PER_PROTEIN} times a week`);
  const missing = open - filled;
  return `${missing === 1 ? "1 night is" : missing + " nights are"} still open. Of your ${all.length} recipes, ${why.join("; ")}. Pick a dinner for ${missing === 1 ? "it" : "them"}, or add more recipes.`;
}

function fill(ctx, week, seed) {
  const kit = makeKit(ctx);
  const rand = rng(seed);
  const nights = week.nights.map(n => Object.assign({}, n, n.skip ? { recipeId: null, picked: false, side: null } : {}));
  const open = nights.map((n, i) => i).filter(i => !nights[i].skip && !nights[i].picked);
  for (const i of open) { nights[i].recipeId = null; nights[i].side = null; }
  const picked = nights.filter(n => n.picked && n.recipeId && kit.byId.has(n.recipeId)).map(n => kit.byId.get(n.recipeId));
  const chosen = [...picked];
  const used = new Set(chosen.map(r => r.id));
  const pool = ctx.recipes.filter(r => kit.usable(r) && kit.rating(r) !== "no");
  const allowed = r => !used.has(r.id) && kindCount(chosen, r.kind) < MAX_PER_PROTEIN;
  // Weeknight slots first: they have the time limit, so they're the hardest to fill.
  const weeknights = open.filter(i => isWeeknight(nights[i].date)).length;
  const slots = [...Array(weeknights).fill(true), ...Array(open.length - weeknights).fill(false)];
  const picks = [];
  for (const needFast of slots) {
    let best = null, bestS = -Infinity;
    for (const r of pool) {
      if (!allowed(r) || (needFast && r.minutes > (ctx.settings.weeknightMax || 45))) continue;
      const s = score(kit, r, chosen, rand);
      if (s > bestS) { best = r; bestS = s; }
    }
    if (best) { chosen.push(best); used.add(best.id); picks.push(best); }
  }
  // PLAN-3: perishable dinners early. Go night by night and take the most perishable dinner that
  // fits, keeping enough quick dinners back for the weeknights still to come.
  const left = [...picks].sort((a, b) => kit.perishScore(b) - kit.perishScore(a));
  let fastNightsLeft = open.filter(i => isWeeknight(nights[i].date)).length;
  for (const i of open) {
    const date = nights[i].date;
    const weeknight = isWeeknight(date);
    if (weeknight) fastNightsLeft--;
    const fastLeft = r => left.filter(x => x !== r && kit.quick(x)).length;
    const pickIdx = left.findIndex(r => kit.fits(r, date) && (weeknight || !kit.quick(r) || fastLeft(r) >= fastNightsLeft));
    if (pickIdx < 0) continue;
    nights[i].recipeId = left[pickIdx].id;
    left.splice(pickIdx, 1);
  }
  const out = Object.assign({}, week, { nights, seed });
  out.nights = addSides(ctx, kit, out.nights);
  const filled = open.filter(i => out.nights[i].recipeId).length;
  out.notes = filled < open.length ? [blockedNote(ctx, kit, open.length, filled)] : [];
  return out;
}

function addSides(ctx, kit, nights) {
  const recipes = nights.filter(n => n.recipeId && kit.byId.has(n.recipeId)).map(n => kit.byId.get(n.recipeId));
  const taken = [];
  return nights.map(n => {
    const r = n.recipeId && kit.byId.get(n.recipeId);
    if (!r || r.veg) return Object.assign({}, n, { side: null });
    const keep = n.side && ctx.foods.byId(n.side) && !P.blockedBy(ctx.foods.byId(n.side), ctx.settings);
    const side = keep ? n.side : pickSide(ctx, kit, recipes, taken);
    taken.push(side);
    return Object.assign({}, n, { side });
  });
}

function emptyWeek(start) {
  return { start, seed: 1, confirmed: false, notes: [], nights: weekDates(start).map(date => ({ date, skip: false, recipeId: null, picked: false, side: null })) };
}
function planWeek(ctx, opts) {
  const week = opts.nights ? Object.assign(emptyWeek(opts.start), { nights: opts.nights }) : emptyWeek(opts.start);
  return fill(ctx, week, opts.seed || 1);
}
const reshuffle = (ctx, week, seed) => fill(ctx, Object.assign({}, week, { confirmed: week.confirmed }), seed);

function others(kit, week, i) {
  return week.nights.filter((n, j) => j !== i && n.recipeId && kit.byId.has(n.recipeId)).map(n => kit.byId.get(n.recipeId));
}
function alternatives(ctx, week, i, n = 5) {
  const kit = makeKit(ctx);
  const date = week.nights[i].date;
  const rest = others(kit, week, i);
  const restSides = week.nights.filter((x, j) => j !== i).map(x => x.side);
  const used = new Set(rest.map(r => r.id));
  if (week.nights[i].recipeId) used.add(week.nights[i].recipeId);
  const base = countToBuy(kit, needMap(kit, [...rest, ...(week.nights[i].recipeId && kit.byId.has(week.nights[i].recipeId) ? [kit.byId.get(week.nights[i].recipeId)] : [])], [...restSides, week.nights[i].side]));
  const flat = () => 0.5;
  return ctx.recipes
    .filter(r => !used.has(r.id) && kit.usable(r) && kit.rating(r) !== "no" && kit.fits(r, date) && kindCount(rest, r.kind) < MAX_PER_PROTEIN)
    .map(r => {
      const side = r.veg ? null : pickSide(ctx, kit, rest, restSides);
      return { recipe: r, s: score(kit, r, rest, flat), delta: countToBuy(kit, needMap(kit, [...rest, r], [...restSides, side])) - base };
    })
    .sort((a, b) => a.delta - b.delta || b.s - a.s || a.recipe.name.localeCompare(b.recipe.name))
    .slice(0, n)
    .map(x => ({ recipeId: x.recipe.id, delta: x.delta, reason: reasonFor(ctx, kit, Object.assign({}, week, { nights: week.nights.map((m, j) => (j === i ? Object.assign({}, m, { recipeId: x.recipe.id, picked: false }) : m)) }), i) }));
}

function swap(ctx, week, i, recipeId) {
  const kit = makeKit(ctx);
  const nights = week.nights.map((n, j) => (j === i ? Object.assign({}, n, { recipeId, picked: !!recipeId, skip: false, side: null }) : n));
  return Object.assign({}, week, { nights: addSides(ctx, kit, nights) });
}
const setPick = swap;
function setSkip(week, i, on) {
  return Object.assign({}, week, { nights: week.nights.map((n, j) => (j === i ? Object.assign({}, n, { skip: !!on, recipeId: on ? null : n.recipeId, picked: on ? false : n.picked, side: on ? null : n.side }) : n)) });
}

/* ---- Describing a week (PLAN-5, PLAN-7, PLAN-13) ---- */
// Pantry basics aren't worth naming in a reason ("uses salt you have").
const BASICS = new Set(["onion", "garlic", "oliveOil", "vegOil", "salt", "pepper", "sugar", "flour", "cornstarch", "bakingPowder", "bakingSoda", "water"]);
function notable(ctx, kit) {
  const weight = id => { const f = ctx.foods.byId(id); return kit.perishable(id) ? 3 : f.spot === "fresh" || f.spot === "freezer" ? 2 : 1; };
  return ids => ids.filter(id => !BASICS.has(id) && ctx.foods.byId(id).spot !== "spices").sort((a, b) => weight(b) - weight(a));
}
const low = s => s.charAt(0).toLowerCase() + s.slice(1);
const listOf = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
function reasonFor(ctx, kit, week, i) {
  const n = week.nights[i];
  const r = kit.byId.get(n.recipeId);
  if (!r) return "";
  const name = id => low(ctx.foods.byId(id).name);
  const parts = [];
  if (n.picked) parts.push("You picked this");
  const pick = notable(ctx, kit);
  const haveUsed = pick(kit.needs(r).filter(id => kit.have.has(id)));
  if (haveUsed.length) parts.push(`uses ${listOf(haveUsed.slice(0, 2).map(name))} you have`);
  // A food to buy that another dinner this week also needs.
  let shared = null;
  week.nights.forEach((m, j) => {
    if (shared || j === i || !m.recipeId || !kit.byId.has(m.recipeId)) return;
    const o = kit.byId.get(m.recipeId);
    const common = pick(kit.needs(r).filter(id => !kit.have.has(id) && kit.needs(o).includes(id)));
    if (common.length) shared = `shares ${name(common[0])} with ${dayName(m.date)}`;
  });
  if (shared) parts.push(shared);
  else {
    const same = !kit.have.has(r.protein) && week.nights.find((m, j) => j !== i && m.recipeId && kit.byId.has(m.recipeId) && kit.byId.get(m.recipeId).protein === r.protein);
    if (same) parts.push(`one pack of ${name(r.protein)} covers this and ${dayName(same.date)}`);
  }
  if (parts.length === (n.picked ? 1 : 0)) parts.push(kit.rating(r) === "fav" ? "a favorite" : r.minutes <= 20 ? "quick to make" : "adds some variety");
  const s = parts.join("; ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function describe(ctx, week) {
  const kit = makeKit(ctx);
  const nights = week.nights.map((n, i) => {
    const r = n.recipeId ? kit.byId.get(n.recipeId) || null : null;
    const d = { date: n.date, day: dayName(n.date), weeknight: isWeeknight(n.date), skip: n.skip, picked: n.picked, recipe: r, side: n.side,
      sideName: n.side && ctx.foods.byId(n.side) ? ctx.foods.byId(n.side).name : null, sideNote: null, reason: "", warn: null, cookDouble: false, makesLeftovers: false, lunch: null };
    // The side's toddler prep note, which the recipe's own notes don't cover (PLAN-9).
    const sf = n.side && ctx.foods.byId(n.side);
    if (sf && sf.hazard && sf.hazardNote && R.hasToddler(ctx.settings)) d.sideNote = sf.hazardNote;
    if (!r) { if (n.recipeId) d.warn = "This recipe was deleted. Swap in another dinner."; return d; }
    d.reason = reasonFor(ctx, kit, week, i);
    const s = kit.safety(r);
    // PLAN-1: a picked dinner is kept, but the app says plainly when it breaks a rule.
    if (s.blocked) d.warn = `${s.blocked}. ${n.picked ? "You picked it, so it stays; swap it if that's a mistake." : "Your household settings changed after this was planned. Swap it."}`;
    else if (s.noSafePrep) d.warn = "Has a food that isn't safe for your youngest. Swap it, or make them something else.";
    else if (!kit.fits(r, n.date)) d.warn = `Takes ${r.minutes} minutes, over your ${ctx.settings.weeknightMax || 45}-minute weeknight limit.`;
    d.makesLeftovers = !!r.leftovers;
    d.cookDouble = !!r.leftovers && r.servings < DOUBLE_BELOW;
    return d;
  });
  nights.forEach((d, i) => {
    const next = nights[i + 1];
    if (d.recipe && d.makesLeftovers && next) next.lunch = d.recipe.name;
  });
  const buy = foodsToBuy(ctx, week, kit);
  return { nights, toBuy: buy.size, dinners: nights.filter(d => d.recipe).length };
}

// Every food the week needs that isn't marked Have, with each dinner's amount (SHOP-1, PLAN-7).
function foodsToBuy(ctx, week, kit = makeKit(ctx)) {
  const m = new Map();
  const add = (id, entry) => { if (kit.have.has(id)) return; if (!m.has(id)) m.set(id, []); m.get(id).push(entry); };
  for (const n of week.nights) {
    const r = n.recipeId && kit.byId.get(n.recipeId);
    if (!r) continue;
    const dbl = !!r.leftovers && r.servings < DOUBLE_BELOW;
    for (const ing of r.ingredients) if (!ing.optional) add(ing.foodId, { date: n.date, recipeId: r.id, amount: ing.amount, double: dbl });
    if (n.side) add(n.side, { date: n.date, recipeId: r.id, amount: "", side: true, double: false });
  }
  return m;
}

return { MAX_PER_PROTEIN, DOUBLE_BELOW, weekDates, upcomingStart, addDays, dayName, isWeeknight, emptyWeek, planWeek, reshuffle,
  alternatives, swap, setPick, setSkip, describeWeek: describe, describe, foodsToBuy };
});
