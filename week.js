/* Meal Planner: through the week (PLAN-14, PLAN-15, PAN-8, APP-4 reminder). Pure functions; no
   DOM. Dates are "YYYY-MM-DD" strings in the phone's own time zone; `today` is passed in, so tests
   can use any day.

   todayIndex(week, today)           -> the night for today, or -1 outside the week
   lockPast(week, today)             -> nights before today marked picked, so a shuffle keeps them
   moveDinner(week, from, to)        -> the two nights' dinners change places (PLAN-14)
   thawTonight(ctx, week, today)     -> [{ date, recipeId, foods }]: tomorrow's dinner uses meat or
                                        fish the pantry keeps in the freezer (PLAN-15)
   checkIn(ctx, week, today)         -> { date, recipeId, foods } for last night's dinner: its
                                        ingredients in the pantry, to update (PAN-8); null when
                                        there's nothing to ask or it was dismissed
   seeCheckIn(week, date)            -> the week with that check-in dismissed (week.seen)
   backupDue(state, now)             -> whole days since the last backup (or since the app was set
                                        up) when 14 or more and not put off; else 0 (APP-4)
   BACKUP_DAYS, SNOOZE_DAYS */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./pantry.js"), require("./planner.js"));
  else root.MP = Object.assign(root.MP || {}, factory(root.MP, root.MP));
})(typeof self !== "undefined" ? self : this, function (P, PL) {
"use strict";

const BACKUP_DAYS = 14, SNOOZE_DAYS = 3, DAY_MS = 864e5;

const todayIndex = (week, today) => (week ? week.nights.findIndex(n => n.date === today) : -1);

function lockPast(week, today) {
  return Object.assign({}, week, { nights: week.nights.map(n => (n.date < today && n.recipeId && !n.skip ? Object.assign({}, n, { picked: true }) : n)) });
}

function moveDinner(week, from, to) {
  if (from === to || !week.nights[from] || !week.nights[to]) return week;
  const part = n => ({ recipeId: n.recipeId, side: n.side, picked: n.picked, skip: n.skip });
  const a = part(week.nights[from]), b = part(week.nights[to]);
  const nights = week.nights.map((n, i) => (i === from ? Object.assign({}, n, b) : i === to ? Object.assign({}, n, a) : n));
  // A dinner the family moved counts as their pick, so a shuffle leaves it there.
  if (a.recipeId) nights[to].picked = true;
  if (b.recipeId) nights[from].picked = true;
  return Object.assign({}, week, { nights });
}

const recipeOf = (ctx, id) => ctx.recipes.find(r => r.id === id);

function thawTonight(ctx, week, today) {
  if (!week) return [];
  const tomorrow = PL.addDays(today, 1);
  const n = week.nights.find(x => x.date === tomorrow);
  if (!n || n.skip || !n.recipeId) return [];
  const r = recipeOf(ctx, n.recipeId);
  if (!r) return [];
  const frozen = r.ingredients.filter(ing => {
    if (ing.optional) return false;
    const f = ctx.foods.byId(ing.foodId);
    const p = ctx.pantry.find(i => i.foodId === ing.foodId);
    return f && p && p.status !== "out" && (f.aisle === "meat" || ing.foodId === r.protein) && P.spotOf(p, ctx.foods) === "freezer";
  }).map(ing => ing.foodId);
  return frozen.length ? [{ date: tomorrow, recipeId: r.id, foods: [...new Set(frozen)] }] : [];
}

function checkIn(ctx, week, today) {
  if (!week) return null;
  const yesterday = PL.addDays(today, -1);
  const n = week.nights.find(x => x.date === yesterday);
  if (!n || n.skip || !n.recipeId || (week.seen || []).includes(yesterday)) return null;
  const r = recipeOf(ctx, n.recipeId);
  if (!r) return null;
  const inPantry = new Set(ctx.pantry.map(i => i.foodId));
  const foods = [...new Set(r.ingredients.filter(i => !i.optional && inPantry.has(i.foodId)).map(i => i.foodId))]
    .filter(id => { const f = ctx.foods.byId(id); return f && f.spot !== "spices"; });
  return foods.length ? { date: yesterday, recipeId: r.id, foods } : null;
}
const seeCheckIn = (week, date) => Object.assign({}, week, { seen: [...new Set([...(week.seen || []), date])] });

function backupDue(state, now = Date.now()) {
  if (!state.settings || !state.settings.setupDone) return 0;
  if (state.backupSnoozeUntil && state.backupSnoozeUntil > now) return 0;
  const since = state.lastBackupAt || state.createdAt;
  if (!since) return 0;
  const days = Math.floor((now - since) / DAY_MS);
  return days >= BACKUP_DAYS ? days : 0;
}

return { BACKUP_DAYS, SNOOZE_DAYS, todayIndex, lockPast, moveDinner, thawTonight, checkIn, seeCheckIn, backupDue };
});
