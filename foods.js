/* Meal Planner: food list helpers (REC-10).
   The data lives in foodList.js; this file adds the labels and lookups every screen shares.

   AISLES, SPOTS, ALLERGENS: ordered [{ id, label }] lists.
   createFoods(list, customFoods?) -> { all, byId(id), search(text, opts), add(food) }
     search ranks: exact name, name starts with, a word starts with, alias match, contains.
   normName(text) -> a lower-case, trimmed, single-spaced, accent-free form for matching. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MP = Object.assign(root.MP || {}, factory());
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

// SHOP-4: the order aisles appear on the shopping list.
const AISLES = [
  { id: "produce", label: "Produce" },
  { id: "meat", label: "Meat & Seafood" },
  { id: "dairy", label: "Dairy & Eggs" },
  { id: "bakery", label: "Bakery" },
  { id: "dry", label: "Dry Goods" },
  { id: "canned", label: "Canned & Jarred" },
  { id: "frozen", label: "Frozen" },
  { id: "spices", label: "Spices" },
  { id: "other", label: "Other" }
];
// PAN-2: storage spots, in the order the pantry shows them.
const SPOTS = [
  { id: "fresh", label: "Fresh", hint: "Fridge and counter produce" },
  { id: "freezer", label: "Freezer", hint: "" },
  { id: "pantry", label: "Pantry", hint: "Dry goods, cans and jars" },
  { id: "spices", label: "Spices", hint: "" }
];
// SET-2 and REC-9: the allergens the app knows. Nut-free covers peanut and treeNut.
const ALLERGENS = [
  { id: "milk", label: "Milk" },
  { id: "egg", label: "Egg" },
  { id: "fish", label: "Fish" },
  { id: "shellfish", label: "Shellfish" },
  { id: "peanut", label: "Peanuts" },
  { id: "treeNut", label: "Tree nuts" },
  { id: "wheat", label: "Wheat" },
  { id: "soy", label: "Soy" },
  { id: "sesame", label: "Sesame" }
];
const STATUSES = ["have", "low", "out"];

const normName = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9&' ]+/g, " ").replace(/\s+/g, " ").trim();

function createFoods(list, customFoods = []) {
  const all = [];
  const map = new Map();
  const add = food => {
    if (map.has(food.id)) throw new Error(`Two foods share the id "${food.id}".`);
    const f = Object.assign({}, food);
    Object.defineProperty(f, "_keys", { value: [normName(f.name), ...(f.aliases || []).map(normName)] });
    all.push(f); map.set(f.id, f);
    return f;
  };
  for (const f of list) add(f);
  for (const f of customFoods) add(Object.assign({ custom: true }, f));

  // Rank 0 is best. Returns -1 when the food doesn't match.
  function rank(f, q) {
    const [name, ...aliases] = f._keys;
    if (name === q) return 0;
    if (aliases.includes(q)) return 1;
    if (name.startsWith(q)) return 2;
    if (name.split(" ").some(w => w.startsWith(q))) return 3;
    if (aliases.some(a => a.startsWith(q) || a.split(" ").some(w => w.startsWith(q)))) return 4;
    if (name.includes(q)) return 5;
    return -1;
  }
  function search(text, opts = {}) {
    const q = normName(text);
    const limit = opts.limit || 8;
    if (!q) return [];
    const hits = [];
    for (const f of all) {
      if (opts.exclude && opts.exclude.has(f.id)) continue;
      const r = rank(f, q);
      if (r >= 0) hits.push([r, f.name.length, f]);
    }
    hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].name.localeCompare(b[2].name));
    return hits.slice(0, limit).map(h => h[2]);
  }
  return { all, byId: id => map.get(id), search, add };
}

const aisleLabel = id => (AISLES.find(a => a.id === id) || AISLES[AISLES.length - 1]).label;
const spotLabel = id => (SPOTS.find(s => s.id === id) || SPOTS[2]).label;

return { AISLES, SPOTS, ALLERGENS, STATUSES, normName, createFoods, aisleLabel, spotLabel };
});
