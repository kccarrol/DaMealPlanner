/* Meal Planner: the shopping list (SHOP-1 to SHOP-9, PAN-7). Pure functions; no DOM.

   The list is saved as S.list:
     { week: the plan's start date, sig: the plan it was made from (see planSig), made: time,
       done: time | null,
       items: [{ foodId, uses: [{ date, recipeId, amount, double, side? }], staple?: true,
                 extra?: true (added by hand, SHOP-6), need?: true (moved from Check at home),
                 checked: boolean, was?: "low" | "out" | "none" (pantry status before checking) }],
       home: [{ foodId, uses, perishable }] }  (SHOP-3: Have foods to check before leaving)
   One item per food: every dinner's amount stays on its use, so the line reads
   "1 lb Tue, 1 lb ×2 Fri" (SHOP-1).

   buildList(ctx, week, prev?, now?)   -> a new list; with prev (Refresh, SHOP-9) checked and
                                          hand-added items and "Need it" choices are kept
   planSig(week)                       -> text that changes whenever the dinners change
   isStale(list, week)                 -> the plan has changed since the list was made
   groupList(list, foods)              -> [{ aisle, label, items }] in shop order (SHOP-4); in each
                                          aisle unchecked first, checked at the bottom (SHOP-5)
   checkOff(list, pantry, foodId, on)  -> { list, pantry }: checking sets the pantry item to Have,
                                          adding it if new (PAN-7); unchecking puts it back
   needIt(list, foodId)                -> moves a Check at home food onto the list (SHOP-3)
   addExtra(list, foodId) / removeExtra(list, foodId)  (SHOP-6)
   usesText(uses)                      -> "1 lb Tue, 1 lb ×2 Fri"
   leftOver(list, recipes)             -> { items, nights: [{ date, recipeId, foods }] } for
                                          "Done shopping" (SHOP-7)
   toText(list, foods, title)          -> the list as plain text to share (SHOP-8)
   shareData(list, foods, title)       -> the compact form a share link carries (SHOP-8) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./foods.js"), require("./pantry.js"), require("./planner.js"));
  else root.MP = Object.assign(root.MP || {}, factory(root.MP, root.MP, root.MP));
})(typeof self !== "undefined" ? self : this, function (F, P, PL) {
"use strict";

const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const shortDay = date => SHORT[new Date(date + "T12:00:00").getDay()];

// Every food the week's dinners and sides use, Have or not, in night order.
function usesOf(ctx, week) {
  const byId = new Map(ctx.recipes.map(r => [r.id, r]));
  const m = new Map();
  const add = (id, use) => { if (!m.has(id)) m.set(id, []); m.get(id).push(use); };
  for (const n of week.nights) {
    if (n.skip || !n.recipeId) continue;
    const r = byId.get(n.recipeId);
    if (!r) continue;
    const double = !!r.leftovers && r.servings < PL.DOUBLE_BELOW;   // PLAN-7
    const seen = new Set();
    for (const ing of r.ingredients) {
      if (ing.optional) continue;
      const use = { date: n.date, recipeId: r.id, amount: ing.amount || "", double };
      // The same food twice in one recipe: join the amounts.
      if (seen.has(ing.foodId)) { const u = m.get(ing.foodId).at(-1); u.amount = [u.amount, use.amount].filter(Boolean).join(" + "); continue; }
      seen.add(ing.foodId); add(ing.foodId, use);
    }
    if (n.side && !seen.has(n.side)) add(n.side, { date: n.date, recipeId: r.id, amount: "", double: false, side: true });
  }
  return m;
}

const planSig = week => week.start + ":" + week.nights.map(n => (n.skip ? "-" : `${n.recipeId || ""}+${n.side || ""}`)).join("|");
const isStale = (list, week) => !!(list && week && (list.week !== week.start || list.sig !== planSig(week)));

function buildList(ctx, week, prev = null, now = Date.now()) {
  const uses = usesOf(ctx, week);
  const pantry = new Map(ctx.pantry.map(i => [i.foodId, i]));
  const status = id => (pantry.get(id) ? pantry.get(id).status : "none");
  const old = new Map(((prev && prev.items) || []).map(i => [i.foodId, i]));
  const items = new Map();
  const put = (id, extra) => { const i = items.get(id) || { foodId: id, uses: uses.get(id) || [], checked: false }; items.set(id, Object.assign(i, extra)); };

  // SHOP-1: every food a dinner needs that isn't marked Have.
  for (const id of uses.keys()) if (status(id) !== "have") put(id, {});
  // SHOP-2: staples that are Low or Out.
  for (const p of ctx.pantry) if (p.staple && p.status !== "have") put(p.foodId, { staple: true });
  // SHOP-9: keep what was checked, added by hand or moved onto the list from Check at home.
  for (const o of old.values()) {
    if (!(o.checked || o.extra || o.need)) continue;
    if (!items.has(o.foodId) && o.need && !uses.has(o.foodId)) continue;   // no dinner needs it now
    put(o.foodId, { checked: !!o.checked });
    const i = items.get(o.foodId);
    if (o.was) i.was = o.was;
    if (o.extra) i.extra = true;
    if (o.need) i.need = true;
    if (o.staple || (pantry.get(o.foodId) || {}).staple) i.staple = true;
  }
  for (const i of items.values()) if ((pantry.get(i.foodId) || {}).staple) i.staple = true;

  // SHOP-3: Have foods used in 2 or more dinners, or that go off fast, to check before leaving.
  const perishable = id => { const f = ctx.foods.byId(id); return !!(f && f.perishable && P.spotOf(pantry.get(id) || { foodId: id }, ctx.foods) !== "freezer"); };
  const home = [];
  for (const [id, u] of uses) {
    if (items.has(id) || status(id) !== "have") continue;
    const dinners = new Set(u.map(x => x.date)).size;
    if (dinners >= 2 || perishable(id)) home.push({ foodId: id, uses: u, perishable: perishable(id) });
  }
  return { week: week.start, sig: planSig(week), made: now, done: prev && prev.week === week.start ? prev.done || null : null,
    items: [...items.values()], home };
}

function groupList(list, foods) {
  const name = id => { const f = foods.byId(id); return f ? f.name : "Unknown food"; };
  const aisleOf = id => { const f = foods.byId(id); return f && F.AISLES.some(a => a.id === f.aisle) ? f.aisle : "other"; };
  return F.AISLES.map(a => ({
    aisle: a.id, label: a.label,
    items: list.items.filter(i => aisleOf(i.foodId) === a.id)
      .sort((x, y) => (x.checked - y.checked) || name(x.foodId).localeCompare(name(y.foodId)))
  })).filter(g => g.items.length);
}

function checkOff(list, pantry, foodId, on) {
  const item = list.items.find(i => i.foodId === foodId);
  if (!item || item.checked === !!on) return { list, pantry };
  const p = pantry.find(i => i.foodId === foodId);
  let next = pantry, was = item.was;
  if (on) {
    was = p ? p.status : "none";
    next = p ? P.setStatus(pantry, foodId, "have") : P.addItem(pantry, foodId, "have");   // PAN-7
  } else if (was) {
    // Put the pantry back as it was before the check.
    if (was === "none") { if (p && !p.staple) next = P.removeItem(pantry, foodId); else if (p) next = P.setStatus(pantry, foodId, "out"); }
    else if (p) next = P.setStatus(pantry, foodId, was);
    was = undefined;
  }
  const items = list.items.map(i => {
    if (i.foodId !== foodId) return i;
    const n = Object.assign({}, i, { checked: !!on });
    if (was) n.was = was; else delete n.was;
    return n;
  });
  return { list: Object.assign({}, list, { items }), pantry: next };
}

function needIt(list, foodId) {
  const h = list.home.find(x => x.foodId === foodId);
  if (!h) return list;
  return Object.assign({}, list, { home: list.home.filter(x => x !== h), items: [...list.items, { foodId, uses: h.uses, need: true, checked: false }] });
}
function addExtra(list, foodId) {
  if (list.items.some(i => i.foodId === foodId)) return list;
  const h = list.home.find(x => x.foodId === foodId);
  if (h) return needIt(list, foodId);
  return Object.assign({}, list, { items: [...list.items, { foodId, uses: [], extra: true, checked: false }] });
}
function removeExtra(list, foodId) {
  return Object.assign({}, list, { items: list.items.filter(i => !(i.foodId === foodId && i.extra && !i.uses.length && !i.staple)) });
}

// "1 lb Tue, 1 lb ×2 Fri"; a side reads "Side Tue"; no amount reads just the day.
function usesText(uses) {
  return uses.map(u => {
    const amt = u.side ? "side" : u.amount ? u.amount + (u.double ? " ×2" : "") : u.double ? "×2" : "";
    return (amt ? amt + " " : "") + shortDay(u.date);
  }).join(", ");
}

function leftOver(list, recipes) {
  const items = list.items.filter(i => !i.checked);
  const byNight = new Map();
  for (const i of items) for (const u of i.uses) {
    const k = u.date + "|" + u.recipeId;
    if (!byNight.has(k)) byNight.set(k, { date: u.date, recipeId: u.recipeId, foods: [] });
    byNight.get(k).foods.push(i.foodId);
  }
  const known = new Set(recipes.map(r => r.id));
  return { items, nights: [...byNight.values()].filter(n => known.has(n.recipeId)).sort((a, b) => a.date.localeCompare(b.date)) };
}

function lineDetail(i) {
  return [i.uses.length ? usesText(i.uses) : "", i.staple ? "Staple" : ""].filter(Boolean).join(" · ");
}
function toText(list, foods, title) {
  const out = [title];
  for (const g of groupList(list, foods)) {
    const left = g.items.filter(i => !i.checked);
    if (!left.length) continue;
    out.push("", g.label.toUpperCase());
    for (const i of left) { const d = lineDetail(i); out.push(`- ${foods.byId(i.foodId) ? foods.byId(i.foodId).name : "Unknown food"}${d ? " (" + d + ")" : ""}`); }
  }
  if (out.length === 1) out.push("", "Everything is checked off.");
  return out.join("\n");
}
// { t: title, g: [[aisle label, [[name, detail], …]], …] }: only what's still to buy.
function shareData(list, foods, title) {
  return { t: title, g: groupList(list, foods).map(g => [g.label, g.items.filter(i => !i.checked)
    .map(i => { const d = lineDetail(i); const n = foods.byId(i.foodId) ? foods.byId(i.foodId).name : "Unknown food"; return d ? [n, d] : [n]; })])
    .filter(g => g[1].length) };
}

return { buildList, planSig, isStale, groupList, checkOff, needIt, addExtra, removeExtra, usesText, leftOver, toText, shareData, shortDay };
});
