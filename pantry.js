/* Meal Planner: the pantry (PAN-1 to PAN-6, PAN-9) and household rules (SET-1 to SET-5).
   Pure functions on the saved state's pieces; no DOM. Each change returns a new array, so the
   caller saves it as a whole.

   Pantry item: { foodId, status: "have"|"low"|"out", staple: boolean, spot?: spot id }
     spot is set only when it differs from the food's own storage spot.

   addItem(pantry, foodId, status?)      -> pantry with the food (unchanged if already there)
   removeItem(pantry, foodId)            -> pantry without it
   setStatus / nextStatus / cycleStatus  -> PAN-3, one tap moves Have -> Low -> Out -> Have
   setStaple(pantry, foodId, on)         -> PAN-4
   setSpot(pantry, foodId, spot, foods)  -> PAN-1, move an item to another storage spot
   spotOf(item, foods)                   -> the item's storage spot
   groupBySpot(pantry, foods)            -> PAN-2, [{ spot, items }] in SPOTS order, items by name
   runningLow(pantry, foods)             -> PAN-5, Low and Out items, Out first, then by name
   makeCustomFood(name, opts, foods)     -> a new food for the custom list (REC-9, SHOP-4: aisle Other)
   renameCustomFood(list, id, name, foods) -> custom foods with one renamed (built-in names never change)
   COMMON_FOODS                          -> PAN-9, food ids offered at setup, by spot
   allergenRule(ids) / isVegetarian(food) / blockedBy(food, settings) -> SET-2, SET-3 hard rules */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./foods.js"));
  else root.MP = Object.assign(root.MP || {}, factory(root.MP));
})(typeof self !== "undefined" ? self : this, function (F) {
"use strict";

const STATUSES = ["have", "low", "out"];
const STATUS_LABEL = { have: "Have", low: "Low", out: "Out" };

const find = (pantry, foodId) => pantry.find(i => i.foodId === foodId);
const update = (pantry, foodId, fn) => pantry.map(i => (i.foodId === foodId ? fn(Object.assign({}, i)) : i));

function addItem(pantry, foodId, status = "have") {
  if (!STATUSES.includes(status)) throw new Error("Unknown status " + status);
  if (find(pantry, foodId)) return pantry;
  return [...pantry, { foodId, status, staple: false }];
}
const removeItem = (pantry, foodId) => pantry.filter(i => i.foodId !== foodId);
function setStatus(pantry, foodId, status) {
  if (!STATUSES.includes(status)) throw new Error("Unknown status " + status);
  return update(pantry, foodId, i => Object.assign(i, { status }));
}
const nextStatus = s => STATUSES[(STATUSES.indexOf(s) + 1) % STATUSES.length];
const cycleStatus = (pantry, foodId) => update(pantry, foodId, i => Object.assign(i, { status: nextStatus(i.status) }));
const setStaple = (pantry, foodId, on) => update(pantry, foodId, i => Object.assign(i, { staple: !!on }));

function spotOf(item, foods) {
  if (item.spot) return item.spot;
  const f = foods.byId(item.foodId);
  return f ? f.spot : "pantry";
}
function setSpot(pantry, foodId, spot, foods) {
  if (!F.SPOTS.some(s => s.id === spot)) throw new Error("Unknown storage spot " + spot);
  return update(pantry, foodId, i => {
    const f = foods.byId(foodId);
    if (f && f.spot === spot) delete i.spot; else i.spot = spot;
    return i;
  });
}

const nameOf = (item, foods) => { const f = foods.byId(item.foodId); return f ? f.name : "Unknown food"; };
const byName = foods => (a, b) => nameOf(a, foods).localeCompare(nameOf(b, foods));

function groupBySpot(pantry, foods) {
  return F.SPOTS.map(s => ({ spot: s.id, items: pantry.filter(i => spotOf(i, foods) === s.id).sort(byName(foods)) }))
    .filter(g => g.items.length);
}
function runningLow(pantry, foods) {
  const order = { out: 0, low: 1 };
  return pantry.filter(i => i.status !== "have").sort((a, b) => order[a.status] - order[b.status] || byName(foods)(a, b));
}

/* ---- Custom foods (REC-9) ---- */
function cleanName(name) {
  const n = String(name || "").replace(/\s+/g, " ").trim();
  if (!n) throw new Error("Type a name for the food.");
  if (n.length > 60) throw new Error("That name is too long. Keep it under 60 letters.");
  return n;
}
function nameTaken(name, foods, exceptId) {
  const n = F.normName(name);
  return foods.all.some(f => f.id !== exceptId && F.normName(f.name) === n);
}
function makeCustomFood(name, opts, foods, now = Date.now()) {
  const n = cleanName(name);
  if (nameTaken(n, foods)) throw new Error(`"${n}" is already in the food list.`);
  const spot = opts && opts.spot && F.SPOTS.some(s => s.id === opts.spot) ? opts.spot : "pantry";
  const allergens = ((opts && opts.allergens) || []).filter(a => F.ALLERGENS.some(x => x.id === a));
  let id;
  do { id = "c" + now.toString(36) + Math.floor(Math.random() * 1296).toString(36); } while (foods.byId(id));
  const food = { id, name: n, spot, aisle: "other", custom: true, allergensAsked: true };
  if (allergens.length) food.allergens = [...new Set(allergens)].sort();
  return food;
}
function renameCustomFood(list, id, name, foods) {
  const n = cleanName(name);
  if (!list.some(f => f.id === id)) throw new Error("Only foods you added can be renamed.");
  if (nameTaken(n, foods, id)) throw new Error(`"${n}" is already in the food list.`);
  return list.map(f => (f.id === id ? Object.assign({}, f, { name: n }) : f));
}

/* ---- PAN-9: common foods offered at first-time setup ---- */
const COMMON_FOODS = {
  fresh: ["onion", "garlic", "carrot", "celery", "potato", "sweetPotato", "broccoli", "spinach", "redPepper", "tomato", "cucumber",
    "lemon", "lime", "banana", "apple", "egg", "wholeMilk", "butter", "cheddar", "mozzarella", "parmesan", "yogurt", "sourCream",
    "chickenBreast", "groundBeef", "groundTurkey"],
  freezer: ["peas", "frozenCorn", "frozenBroccoli", "frozenGreenBeans", "mixedVeg", "frozenBerries"],
  pantry: ["rice", "spaghetti", "penne", "macaroni", "oats", "flour", "bread", "flourTortilla", "blackBeans", "chickpeas",
    "dicedTomatoes", "tomatoSauce", "marinara", "chickenBroth", "peanutButter", "oliveOil", "vegOil", "soySauce", "honey",
    "sugar", "brownSugar", "ketchup", "mayo", "salsa"],
  spices: ["salt", "pepper", "garlicPowder", "onionPowder", "cumin", "chiliPowder", "paprika", "oregano", "cinnamon", "italianSeasoning"]
};

/* ---- Household rules (SET-2, SET-3) ---- */
// Nut-free means no peanuts and no tree nuts.
const NUT_FREE = ["peanut", "treeNut"];
// Foods that aren't vegetarian although they're outside the meat aisle.
const NOT_VEGETARIAN = new Set(["fishSticks", "tilapia", "shrimp", "tuna", "cannedSalmon", "chickenBroth", "beefBroth", "worcestershire", "fishSauce"]);
const isVegetarian = food => !(food.aisle === "meat" || NOT_VEGETARIAN.has(food.id) || (food.allergens || []).some(a => a === "fish" || a === "shellfish"));
const DIETS = [{ id: "vegetarian", label: "Vegetarian", hint: "No meat, poultry or fish" }];

// Why a food breaks the household's rules, in plain words, or null if it's fine.
function blockedBy(food, settings) {
  const hit = (food.allergens || []).filter(a => (settings.allergies || []).includes(a));
  if (hit.length) return "Contains " + hit.map(a => F.ALLERGENS.find(x => x.id === a).label.toLowerCase()).join(" and ");
  if ((settings.avoid || []).includes(food.id)) return "On your foods-to-avoid list";
  if ((settings.diets || []).includes("vegetarian") && !isVegetarian(food)) return "Not vegetarian";
  return null;
}

/* ---- Settings limits (SET-1, SET-4, SET-5) ---- */
const LIMITS = { adults: [1, 8], children: [0, 6], childAge: [0, 17], weeknightMax: [15, 120] };
const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

return { STATUSES, STATUS_LABEL, addItem, removeItem, setStatus, nextStatus, cycleStatus, setStaple, setSpot, spotOf,
  groupBySpot, runningLow, makeCustomFood, renameCustomFood, COMMON_FOODS, NUT_FREE, DIETS, isVegetarian, blockedBy,
  LIMITS, clampSetting: clamp, DAYS };
});
