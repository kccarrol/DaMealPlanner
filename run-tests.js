/* Meal Planner unit tests. Run with Node 18+ from this folder:  node run-tests.js  */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { FOOD_LIST } = require("./foodList.js");
const F = require("./foods.js");
const St = require("./store.js");

let failed = 0, count = 0;
function test(name, fn) {
  count++;
  try { fn(); console.log("  ok   " + name); }
  catch (e) { failed++; console.log("  FAIL " + name + "\n       " + e.message); }
}
const read = f => fs.readFileSync(path.join(__dirname, f), "utf8");
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), keys: () => [...m.keys()], _m: m };
}

console.log("Food list");
test("about 300 foods, each with a unique id and name", () => {
  assert.ok(FOOD_LIST.length >= 250 && FOOD_LIST.length <= 350, `${FOOD_LIST.length} foods`);
  const ids = new Set(), names = new Set();
  for (const f of FOOD_LIST) {
    assert.match(f.id, /^[a-zA-Z0-9]+$/, `bad id ${f.id}`);
    assert.ok(!ids.has(f.id), `duplicate id ${f.id}`); ids.add(f.id);
    const n = F.normName(f.name);
    assert.ok(n, `${f.id} has no name`);
    assert.ok(!names.has(n), `duplicate name ${f.name}`); names.add(n);
  }
});
test("every food has a valid storage spot, aisle, allergens and hazard", () => {
  const spots = new Set(F.SPOTS.map(s => s.id)), aisles = new Set(F.AISLES.map(a => a.id)), alg = new Set(F.ALLERGENS.map(a => a.id));
  for (const f of FOOD_LIST) {
    assert.ok(spots.has(f.spot), `${f.id}: spot ${f.spot}`);
    assert.ok(aisles.has(f.aisle) && f.aisle !== "other", `${f.id}: aisle ${f.aisle}`);
    for (const a of f.allergens || []) assert.ok(alg.has(a), `${f.id}: allergen ${a}`);
    if (f.hazard) {
      assert.ok(["prepare", "avoid"].includes(f.hazard), `${f.id}: hazard ${f.hazard}`);
      assert.ok(f.hazardNote, `${f.id}: a hazard needs a prep note`);
    }
    if (f.perishable) assert.ok(f.spot === "fresh" || f.spot === "pantry", `${f.id}: perishable in ${f.spot}`);
  }
});
test("spot and aisle agree for the obvious cases", () => {
  const by = id => FOOD_LIST.find(f => f.id === id);
  assert.equal(by("cilantro").spot, "fresh"); assert.equal(by("cilantro").aisle, "produce"); assert.ok(by("cilantro").perishable);
  assert.equal(by("peas").spot, "freezer"); assert.equal(by("peas").aisle, "frozen");
  assert.equal(by("rice").spot, "pantry"); assert.equal(by("rice").aisle, "dry"); assert.ok(!by("rice").perishable);
  assert.equal(by("blackBeans").aisle, "canned");
  assert.equal(by("cumin").spot, "spices");
  assert.equal(by("salmon").aisle, "meat");
  assert.deepEqual(by("peanutButter").allergens, ["peanut"]);
  assert.equal(by("grapes").hazard, "prepare");
  assert.equal(by("honey").avoidAge, 1);
});
test("each allergen appears on at least one food", () => {
  for (const a of F.ALLERGENS) assert.ok(FOOD_LIST.some(f => (f.allergens || []).includes(a.id)), a.id);
});

console.log("Food search");
const foods = F.createFoods(FOOD_LIST);
test("exact name comes first", () => assert.equal(foods.search("cilantro")[0].id, "cilantro"));
test("matches the start of a name, then the start of any word", () => {
  const r = foods.search("chick").map(f => f.id);
  assert.ok(r.includes("chickenBreast") && r.includes("chickpeas"), r.join(","));
  assert.ok(foods.search("beans").length >= 5);
});
test("matches aliases, ignores case, accents and extra spaces", () => {
  assert.equal(foods.search("onions")[0].id, "onion");
  assert.equal(foods.search("  CILANTRÓ ")[0].id, "cilantro");
});
test("empty text finds nothing; limit and exclude are honoured", () => {
  assert.deepEqual(foods.search(""), []);
  assert.equal(foods.search("a", { limit: 3 }).length, 3);
  assert.ok(!foods.search("cilantro", { exclude: new Set(["cilantro"]) }).some(f => f.id === "cilantro"));
});
test("custom foods are searchable and can't reuse an id", () => {
  const fx = F.createFoods(FOOD_LIST, [{ id: "c1", name: "Grandma's salsa verde", spot: "fresh", aisle: "other" }]);
  assert.equal(fx.search("grandma")[0].id, "c1");
  assert.equal(fx.byId("c1").custom, true);
  assert.throws(() => F.createFoods(FOOD_LIST, [{ id: "rice", name: "x" }]), /share the id/);
});
test("labels for aisles and spots", () => {
  assert.equal(F.aisleLabel("meat"), "Meat & Seafood");
  assert.equal(F.aisleLabel("nope"), "Other");
  assert.equal(F.spotLabel("freezer"), "Freezer");
  assert.deepEqual(F.AISLES.map(a => a.label), ["Produce", "Meat & Seafood", "Dairy & Eggs", "Bakery", "Dry Goods", "Canned & Jarred", "Frozen", "Spices", "Other"]);
});

console.log("Saved data and backups");
const T0 = Date.UTC(2026, 11, 6, 12);
test("a new phone starts with the defaults", () => {
  const { state, notice } = St.createStore(memStorage(), () => T0).load();
  assert.equal(notice, undefined);
  assert.equal(state.schema, St.SCHEMA);
  assert.equal(state.settings.adults, 2);
  assert.deepEqual(state.settings.children, [{ age: 2 }]);
  assert.deepEqual(state.settings.allergies, []);
  assert.equal(state.settings.weeknightMax, 45);
  assert.equal(state.settings.setupDone, false);
});
test("save then load gives back the same data", () => {
  const mem = memStorage(), s = St.createStore(mem, () => T0);
  const st = s.load().state;
  st.pantry.push({ foodId: "rice", status: "low", staple: true });
  st.settings.allergies = ["peanut", "treeNut"];
  s.save(st);
  assert.deepEqual(St.createStore(mem).load().state, st);
});
test("damaged data is set aside, never deleted, and the app starts fresh", () => {
  const mem = memStorage({ [St.STORE_KEY]: "{not json" });
  const r = St.createStore(mem, () => T0).load();
  assert.match(r.notice, /couldn't be read/);
  assert.deepEqual(r.state.pantry, []);
  const aside = mem.keys().find(k => k.startsWith(St.STORE_KEY + "-damaged-2026-12-06"));
  assert.ok(aside, "damaged copy kept");
  assert.equal(mem.getItem(aside), "{not json");
  assert.equal(mem.getItem(St.STORE_KEY), "{not json", "original left untouched until the next save");
});
test("storage that refuses to save gives a plain message", () => {
  const full = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } };
  assert.throws(() => St.createStore(full).save(St.freshState()), /storage for this app is full/);
});
test("missing fields are filled with defaults", () => {
  const st = St.migrate({ schema: 1, settings: { adults: 3 }, pantry: [{ foodId: "rice", status: "have" }] });
  assert.equal(st.settings.adults, 3);
  assert.equal(st.settings.weeknightMax, 45);
  assert.deepEqual(st.recipes, []);
  assert.deepEqual(st.ratings, {});
  assert.equal(st.pantry.length, 1);
});
test("data from a newer version is refused, not overwritten", () => {
  assert.throws(() => St.migrate({ schema: St.SCHEMA + 1 }), /newer version/);
  // An older copy of the app opening newer data: a message, no saving, the record untouched.
  const raw = JSON.stringify({ schema: St.SCHEMA + 1, pantry: [{ foodId: "rice" }] });
  const mem = memStorage({ [St.STORE_KEY]: raw });
  const store = St.createStore(mem);
  const r = store.load();
  assert.match(r.notice, /newer version of the app/);
  assert.throws(() => store.save(r.state), /Nothing was saved/);
  assert.equal(mem.getItem(St.STORE_KEY), raw);
  assert.equal(mem.keys().length, 1, "not set aside as damaged either");
  assert.throws(() => St.migrate([]), /isn't Meal Planner data/);
  assert.throws(() => St.migrate({ hello: 1 }), /isn't Meal Planner data/);
});
test("a backup restores to identical data", () => {
  const st = St.freshState(T0);
  st.pantry.push({ foodId: "cilantro", status: "have", staple: false });
  st.customFoods.push({ id: "c1", name: "Diapers", spot: "pantry", aisle: "other", custom: true });
  st.lastBackupAt = T0;
  const text = St.makeBackup(st, "1", T0);
  const file = JSON.parse(text);
  assert.equal(file.app, "meal-planner"); assert.equal(file.appVersion, "1"); assert.equal(file.exportedAt, "2026-12-06T12:00:00.000Z");
  assert.deepEqual(St.readBackup(text), st);
});
test("a file that isn't a backup gets a plain message", () => {
  assert.throws(() => St.readBackup("hello"), /isn't a Meal Planner backup/);
  assert.throws(() => St.readBackup(JSON.stringify({ app: "other", kind: "backup", data: {} })), /isn't a Meal Planner backup/);
  assert.throws(() => St.readBackup(JSON.stringify({ app: "meal-planner", kind: "backup", data: { schema: 99 } })), /newer version/);
});
test("backup file name carries the date", () => assert.equal(St.backupFileName(new Date(2026, 0, 5)), "meal-planner-backup-2026-01-05.json"));

console.log("Pantry");
const P = require("./pantry.js");
test("add puts a food in once, as Have, not a staple", () => {
  let p = P.addItem([], "rice");
  assert.deepEqual(p, [{ foodId: "rice", status: "have", staple: false }]);
  assert.equal(P.addItem(p, "rice"), p, "adding again changes nothing");
  p = P.addItem(p, "cilantro", "low");
  assert.equal(p[1].status, "low");
  assert.throws(() => P.addItem([], "x", "gone"));
});
test("one tap moves Have to Low to Out and back to Have (PAN-3)", () => {
  let p = P.addItem([], "rice");
  const seen = [];
  for (let i = 0; i < 4; i++) { seen.push(p[0].status); p = P.cycleStatus(p, "rice"); }
  assert.deepEqual(seen, ["have", "low", "out", "have"]);
});
test("changes never modify the list passed in", () => {
  const p = P.addItem([], "rice"), frozen = JSON.stringify(p);
  P.cycleStatus(p, "rice"); P.setStaple(p, "rice", true); P.setSpot(p, "rice", "freezer", foods); P.removeItem(p, "rice");
  assert.equal(JSON.stringify(p), frozen);
});
test("staples, remove (PAN-1, PAN-4)", () => {
  let p = P.addItem(P.addItem([], "rice"), "salt");
  p = P.setStaple(p, "salt", true);
  assert.equal(p.find(i => i.foodId === "salt").staple, true);
  p = P.removeItem(p, "rice");
  assert.deepEqual(p.map(i => i.foodId), ["salt"]);
});
test("grouped by storage spot in order, names A to Z (PAN-2)", () => {
  let p = [];
  for (const id of ["salt", "rice", "peas", "spinach", "cumin", "apple"]) p = P.addItem(p, id);
  const g = P.groupBySpot(p, foods);
  assert.deepEqual(g.map(x => x.spot), ["fresh", "freezer", "pantry", "spices"]);
  assert.deepEqual(g[0].items.map(i => i.foodId), ["apple", "spinach"]);
  assert.deepEqual(g[3].items.map(i => i.foodId), ["cumin", "salt"]);
});
test("an item can move to another storage spot, and back (PAN-1)", () => {
  let p = P.addItem([], "chickenBreast");
  p = P.setSpot(p, "chickenBreast", "freezer", foods);
  assert.equal(p[0].spot, "freezer");
  assert.equal(P.spotOf(p[0], foods), "freezer");
  assert.deepEqual(P.groupBySpot(p, foods).map(g => g.spot), ["freezer"]);
  p = P.setSpot(p, "chickenBreast", "fresh", foods);
  assert.equal(p[0].spot, undefined, "back to its own spot clears the override");
  assert.throws(() => P.setSpot(p, "chickenBreast", "garage", foods));
});
test("Running low lists Out first, then Low, by name (PAN-5)", () => {
  let p = [];
  for (const id of ["rice", "salt", "apple", "milk2", "cumin"]) p = P.addItem(p, id);
  p = P.setStatus(p, "salt", "low"); p = P.setStatus(p, "apple", "low"); p = P.setStatus(p, "cumin", "out");
  assert.deepEqual(P.runningLow(p, foods).map(i => i.foodId), ["cumin", "apple", "salt"]);
});
test("custom foods: aisle Other, allergens asked once, unique names (REC-9)", () => {
  const fx = F.createFoods(FOOD_LIST);
  const f = P.makeCustomFood("  Grandma's   salsa ", { spot: "fresh", allergens: ["sesame", "sesame", "bogus"] }, fx);
  assert.equal(f.name, "Grandma's salsa"); assert.equal(f.aisle, "other"); assert.equal(f.spot, "fresh");
  assert.deepEqual(f.allergens, ["sesame"]); assert.equal(f.custom, true); assert.equal(f.allergensAsked, true);
  assert.ok(!fx.byId(f.id));
  assert.throws(() => P.makeCustomFood("Cilantro", {}, fx), /already in the food list/);
  assert.throws(() => P.makeCustomFood("   ", {}, fx), /Type a name/);
  assert.equal(P.makeCustomFood("Diapers", {}, fx).spot, "pantry");
});
test("only custom foods can be renamed", () => {
  const c = P.makeCustomFood("Diapers", {}, foods);
  const fx = F.createFoods(FOOD_LIST, [c]);
  const list = P.renameCustomFood([c], c.id, "Diapers size 4", fx);
  assert.equal(list[0].name, "Diapers size 4");
  assert.throws(() => P.renameCustomFood([c], "rice", "Rice!", fx), /Only foods you added/);
  assert.throws(() => P.renameCustomFood([c], c.id, "white rice", F.createFoods(FOOD_LIST, [c, { id: "c2", name: "white rice" }])), /already/);
});
test("every common food for setup is on the food list, in the right spot (PAN-9)", () => {
  const all = Object.entries(P.COMMON_FOODS);
  assert.deepEqual(all.map(a => a[0]), ["fresh", "freezer", "pantry", "spices"]);
  for (const [spot, ids] of all) for (const id of ids) {
    const f = foods.byId(id);
    assert.ok(f, `${id} not on the food list`);
    assert.equal(f.spot, spot, `${id} is in ${f.spot}, listed under ${spot}`);
  }
});
test("household rules: allergens, nut-free, foods to avoid, vegetarian (SET-2, SET-3)", () => {
  const set = { allergies: [], avoid: [], diets: [] };
  assert.equal(P.blockedBy(foods.byId("peanutButter"), set), null);
  assert.equal(P.blockedBy(foods.byId("peanutButter"), Object.assign({}, set, { allergies: P.NUT_FREE })), "Contains peanuts");
  assert.equal(P.blockedBy(foods.byId("walnuts"), Object.assign({}, set, { allergies: P.NUT_FREE })), "Contains tree nuts");
  assert.equal(P.blockedBy(foods.byId("cilantro"), Object.assign({}, set, { avoid: ["cilantro"] })), "On your foods-to-avoid list");
  const veg = Object.assign({}, set, { diets: ["vegetarian"] });
  for (const id of ["chickenBreast", "salmon", "shrimp", "chickenBroth", "fishSauce", "tuna"]) assert.equal(P.blockedBy(foods.byId(id), veg), "Not vegetarian", id);
  for (const id of ["vegBroth", "tofu", "grahamCrackers", "egg", "cheddar"]) assert.equal(P.blockedBy(foods.byId(id), veg), null, id);
});
test("settings limits", () => {
  assert.equal(P.clampSetting(0, P.LIMITS.adults), 1);
  assert.equal(P.clampSetting("200", P.LIMITS.weeknightMax), 120);
  assert.equal(P.clampSetting(2.6, P.LIMITS.childAge), 3);
});

console.log("Recipes");
const R = require("./recipes.js");
const { STARTER_RECIPES } = require("./starterRecipes.js");
const fam = (o = {}) => Object.assign({ adults: 2, children: [{ age: 2 }], allergies: [], diets: [], avoid: [] }, o);
test("27 starter dinners, each complete and using only foods on the food list (REC-1, REC-3)", () => {
  assert.equal(STARTER_RECIPES.length, 27);
  const ids = new Set();
  for (const r of STARTER_RECIPES) {
    assert.ok(!ids.has(r.id), "duplicate " + r.id); ids.add(r.id);
    assert.deepEqual(R.validateRecipe(r, foods), [], r.id);
    assert.ok(r.steps.length >= 1, r.id + " has steps");
    for (const i of r.ingredients) assert.ok(foods.byId(i.foodId), `${r.id}: ${i.foodId}`);
    assert.ok(r.minutes <= 45, `${r.id} fits a weeknight`);
    assert.ok(r.servings >= 4 && r.servings <= 8, `${r.id} serves ${r.servings}`);
  }
});
test("every starter names its protein and starch; a blank vegetable is allowed (REC-5)", () => {
  for (const r of STARTER_RECIPES) {
    const ids = new Set(r.ingredients.map(i => i.foodId));
    assert.ok(ids.has(r.protein) && ids.has(r.starch), r.id);
    assert.ok(r.veg === null || ids.has(r.veg), r.id);
  }
  assert.equal(STARTER_RECIPES.find(r => r.id === "enchiladaBake").veg, null);
  assert.equal(STARTER_RECIPES.find(r => r.id === "lemonChickenOrzo").starch, "orzo");
});
test("starters share ingredients, so the planner has overlap to work with", () => {
  const count = new Map();
  for (const r of STARTER_RECIPES) for (const id of new Set(r.ingredients.map(i => i.foodId))) count.set(id, (count.get(id) || 0) + 1);
  const shared = [...count.values()].filter(n => n >= 3).length;
  assert.ok(shared >= 15, `${shared} foods are in 3 or more dinners`);
  assert.ok(STARTER_RECIPES.filter(r => r.leftovers).length >= 15);
  assert.ok(STARTER_RECIPES.filter(r => r.toddler).length >= 15);
});
test("amounts are split from the words as written", () => {
  assert.deepEqual(R.splitAmount("1 1/2 lb ground beef"), { amount: "1 1/2 lb", as: "ground beef" });
  assert.deepEqual(R.splitAmount("64 fl oz vegetable broth"), { amount: "64 fl oz", as: "vegetable broth" });
  assert.deepEqual(R.splitAmount("2 cloves garlic"), { amount: "2 cloves", as: "garlic" });
  assert.deepEqual(R.splitAmount("1 onion"), { amount: "1", as: "onion" });
  assert.deepEqual(R.splitAmount("salt to taste"), { amount: "", as: "salt to taste" });
});
test("household allergens and avoided foods block a recipe; optional ones are left out (PLAN-9)", () => {
  const chili = STARTER_RECIPES.find(r => r.id === "turkeyChili");
  assert.equal(R.safety(chili, foods, fam()).blocked, null);
  assert.match(R.safety(chili, foods, fam({ allergies: ["milk"] })).blocked, /Contains milk \(cheddar cheese\)/);
  assert.match(R.safety(chili, foods, fam({ avoid: ["greenPepper"] })).blocked, /foods-to-avoid/);
  assert.match(R.safety(chili, foods, fam({ diets: ["vegetarian"] })).blocked, /Not vegetarian/);
  const salmon = STARTER_RECIPES.find(r => r.id === "teriyakiSalmon");
  const s = R.safety(salmon, foods, fam({ allergies: ["sesame"] }));
  assert.equal(s.blocked, null, "sesame seeds are optional");
  assert.deepEqual(s.leaveOut, ["sesameSeeds"]);
  assert.match(R.safety(salmon, foods, fam({ allergies: ["fish"] })).blocked, /fish/);
});
test("toddler hazards show prep notes only when there's an under-4 (REC-7, PLAN-9)", () => {
  const chili = STARTER_RECIPES.find(r => r.id === "turkeyChili");
  const s = R.safety(chili, foods, fam());
  assert.ok(s.hazards.some(h => h.foodId === "kidneyBeans" && /mash/.test(h.note)));
  assert.equal(s.noSafePrep, false);
  assert.deepEqual(R.safety(chili, foods, fam({ children: [{ age: 6 }] })).hazards, []);
  const nuts = { ingredients: [{ foodId: "peanuts", amount: "1 cup" }] };
  assert.equal(R.safety(nuts, foods, fam()).noSafePrep, true);
  const honey = { ingredients: [{ foodId: "honey", amount: "1 tbsp" }] };
  assert.equal(R.safety(honey, foods, fam()).noSafePrep, false, "honey is fine from age 1");
  assert.equal(R.safety(honey, foods, fam({ children: [{ age: 0 }] })).noSafePrep, true);
});
test("the family's copy of a starter replaces it; own recipes follow (REC-2)", () => {
  const copy = Object.assign({}, STARTER_RECIPES[1], { name: "Our sheet-pan chicken", own: true, replaces: STARTER_RECIPES[1].id });
  const mine = { id: "r1", name: "Tacos", own: true };
  const all = R.allRecipes(STARTER_RECIPES, [copy, mine]);
  assert.equal(all.length, 28);
  assert.equal(all[1].name, "Our sheet-pan chicken");
  assert.equal(all[27].id, "r1");
});
test("ratings default to OK (REC-8)", () => {
  assert.equal(R.ratingOf({}, "x"), "ok");
  assert.equal(R.ratingOf({ x: "fav" }, "x"), "fav");
  assert.deepEqual(R.RATINGS.map(r => r.label), ["Favorite", "OK", "Don't plan"]);
});
test("a new recipe is checked in plain words before saving (REC-2, REC-3, REC-5)", () => {
  const p = R.validateRecipe({ name: " ", minutes: "x", servings: 0, ingredients: [] }, foods);
  assert.ok(p.includes("Give the recipe a name."));
  assert.ok(p.some(x => /Hands-on time/.test(x)));
  assert.ok(p.includes("Add at least one ingredient."));
  const d = { id: "r1", name: "  Quesadillas  ", minutes: 15, servings: 4, protein: "blackBeans", starch: "flourTortilla", veg: "redPepper",
    ingredients: [{ foodId: "blackBeans", amount: "1 can" }, { foodId: "flourTortilla", amount: "8" }, { foodId: "cheddar", amount: "2 cups", as: "shredded cheddar" }],
    steps: "Fill the tortillas.\n\n Cook 3 minutes a side. ", leftovers: false, toddler: " Cut into strips. " };
  assert.deepEqual(R.validateRecipe(d, foods), ["The vegetable must be one of the ingredients."]);
  d.ingredients.push({ foodId: "redPepper", amount: "1" });
  assert.deepEqual(R.validateRecipe(d, foods), []);
  const r = R.cleanDraft(d, foods);
  assert.equal(r.name, "Quesadillas"); assert.equal(r.kind, "beans"); assert.equal(r.own, true);
  assert.deepEqual(r.steps, ["Fill the tortillas.", "Cook 3 minutes a side."]);
  assert.equal(r.toddler, "Cut into strips.");
  assert.deepEqual(r.ingredients[2], { foodId: "cheddar", amount: "2 cups", as: "shredded cheddar" });
});
test("main protein kinds", () => {
  const k = id => R.proteinKind(id, foods);
  assert.equal(k("chickenThighs"), "chicken"); assert.equal(k("groundBeef"), "beef"); assert.equal(k("sausage"), "pork");
  assert.equal(k("salmon"), "fish"); assert.equal(k("egg"), "egg"); assert.equal(k("blackBeans"), "beans"); assert.equal(k("ricotta"), "dairy");
});

console.log("Planner");
const PL = require("./planner.js");
const START = "2026-12-12";   // a Saturday
const ctxOf = (o = {}) => Object.assign({ recipes: STARTER_RECIPES, foods, pantry: [], settings: fam({ weeknightMax: 45 }), ratings: {} }, o);
const pantryOf = (ids, status = "have") => ids.map(foodId => ({ foodId, status, staple: false }));
const recOf = id => STARTER_RECIPES.find(r => r.id === id);
const planned = w => w.nights.filter(n => n.recipeId).map(n => recOf(n.recipeId) || n.recipeId);
test("dates: the plan week starts on the next shopping day, today included (SET-4)", () => {
  assert.equal(PL.upcomingStart("2026-12-12", 6), "2026-12-12");
  assert.equal(PL.upcomingStart("2026-12-06", 6), "2026-12-12");
  assert.equal(PL.upcomingStart("2026-12-06", 0), "2026-12-06");
  assert.deepEqual(PL.weekDates("2026-12-28").slice(3, 5), ["2026-12-31", "2027-01-01"]);
  assert.equal(PL.dayName("2026-12-12"), "Saturday");
  assert.ok(PL.isWeeknight("2026-12-14") && !PL.isWeeknight("2026-12-13"));
});
test("one tap with no picks gives a full week (PLAN-12)", () => {
  const w = PL.planWeek(ctxOf(), { start: START, seed: 7 });
  assert.equal(w.nights.length, 7);
  assert.equal(planned(w).length, 7);
  assert.deepEqual(w.notes, []);
});
test("reshuffling gives different weeks (PLAN-6)", () => {
  const weeks = new Set();
  for (let seed = 1; seed <= 12; seed++) weeks.add(PL.planWeek(ctxOf(), { start: START, seed }).nights.map(n => n.recipeId).sort().join());
  assert.ok(weeks.size >= 6, `${weeks.size} different weeks from 12 shuffles`);
});
test("no repeats; a protein at most 3 times (PLAN-4)", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const w = PL.planWeek(ctxOf(), { start: START, seed });
    const ids = w.nights.map(n => n.recipeId);
    assert.equal(new Set(ids).size, 7, "seed " + seed);
    const kinds = {};
    for (const r of planned(w)) kinds[r.kind] = (kinds[r.kind] || 0) + 1;
    assert.ok(Object.values(kinds).every(n => n <= PL.MAX_PER_PROTEIN), JSON.stringify(kinds));
  }
});
test("picked dinners are never changed, even when they break a rule (PLAN-1)", () => {
  const nights = PL.weekDates(START).map(date => ({ date, skip: false, recipeId: null, picked: false, side: null }));
  nights[2] = Object.assign(nights[2], { recipeId: "macCheeseBroccoli", picked: true });
  nights[5] = Object.assign(nights[5], { recipeId: "potRoast", picked: true });
  const ctx = ctxOf({ settings: fam({ allergies: ["milk"] }) });
  const w = PL.planWeek(ctx, { start: START, nights, seed: 3 });
  assert.equal(w.nights[2].recipeId, "macCheeseBroccoli"); assert.equal(w.nights[5].recipeId, "potRoast");
  const d = PL.describe(ctx, w);
  assert.match(d.nights[2].warn, /Contains milk.*You picked it, so it stays/);
  assert.match(d.nights[2].reason, /^You picked this/);
  for (const r of planned(w)) if (r.id !== "macCheeseBroccoli") assert.equal(R.safety(r, foods, ctx.settings).blocked, null, r.id);
  // Re-shuffling keeps both picks.
  const w2 = PL.reshuffle(ctx, w, 99);
  assert.equal(w2.nights[2].recipeId, "macCheeseBroccoli"); assert.equal(w2.nights[5].recipeId, "potRoast");
});
test("skipped nights stay empty", () => {
  let w = PL.emptyWeek(START);
  w = PL.setSkip(w, 0, true); w = PL.setSkip(w, 6, true);
  w = PL.reshuffle(ctxOf(), w, 4);
  assert.equal(w.nights[0].recipeId, null); assert.equal(w.nights[6].recipeId, null);
  assert.equal(planned(w).length, 5);
  assert.equal(PL.describe(ctxOf(), w).dinners, 5);
});
test("allergies, avoided foods, diet and Don't plan are hard rules for filled nights (PLAN-9, REC-8)", () => {
  const ctx = ctxOf({ settings: fam({ allergies: ["milk", "wheat"], avoid: ["onion"] }), ratings: { friedRice: "no" } });
  for (let seed = 1; seed <= 20; seed++) {
    const w = PL.planWeek(ctx, { start: START, seed });
    for (const r of planned(w)) {
      assert.equal(R.safety(r, foods, ctx.settings).blocked, null, r.id);
      assert.notEqual(r.id, "friedRice");
    }
  }
  const veg = ctxOf({ settings: fam({ diets: ["vegetarian"] }) });
  for (const r of planned(PL.planWeek(veg, { start: START, seed: 2 }))) assert.ok(["beans", "lentils", "egg", "dairy", "tofu"].includes(r.kind), r.id);
});
test("weeknights stay within the hands-on limit (PLAN-8)", () => {
  const ctx = ctxOf({ settings: fam({ weeknightMax: 20 }) });
  const w = PL.planWeek(ctx, { start: START, seed: 5 });
  w.nights.forEach(n => { if (n.recipeId && PL.isWeeknight(n.date)) assert.ok(recOf(n.recipeId).minutes <= 20, n.date + " " + n.recipeId); });
  const quick = STARTER_RECIPES.filter(r => r.minutes <= 20).length;
  assert.ok(quick >= 5, "enough quick starters for 5 weeknights");
  assert.equal(planned(w).length, 7);
});
test("too few recipes: fills what it can and names the rules (PLAN-11)", () => {
  const ctx = ctxOf({ settings: fam({ allergies: ["milk", "wheat", "egg"], diets: ["vegetarian"] }) });
  const w = PL.planWeek(ctx, { start: START, seed: 1 });
  const n = planned(w).length;
  assert.ok(n < 7, `${n} filled`);
  assert.equal(w.notes.length, 1);
  assert.match(w.notes[0], /still open\. Of your 27 recipes, \d+ break your allergies, diet or foods to avoid/);
});
test("overlap: the plan needs far fewer foods than seven random dinners (PLAN-2)", () => {
  const ctx = ctxOf();
  const w = PL.planWeek(ctx, { start: START, seed: 11 });
  const planBuy = PL.describe(ctx, w).toBuy;
  const r = (s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)(42);
  let total = 0;
  for (let k = 0; k < 40; k++) {
    const pick = [...STARTER_RECIPES].sort(() => r() - 0.5).slice(0, 7);
    total += new Set(pick.flatMap(x => x.ingredients.filter(i => !i.optional).map(i => i.foodId))).size;
  }
  assert.ok(planBuy < total / 40 - 5, `plan ${planBuy} foods vs random ${(total / 40).toFixed(1)}`);
});
test("foods at home are used first (PLAN-2, step 1)", () => {
  const pantry = pantryOf(["redLentils", "spinach", "rice", "lemon", "onion", "garlic", "turmeric", "cumin", "dicedTomatoes", "vegOil"]);
  const w = PL.planWeek(ctxOf({ pantry }), { start: START, seed: 1 });
  assert.ok(w.nights.some(n => n.recipeId === "lentilDal"), "the dinner made almost entirely from the pantry is planned");
  const d = PL.describe(ctxOf({ pantry }), w);
  const dal = d.nights.find(n => n.recipe && n.recipe.id === "lentilDal");
  assert.match(dal.reason, /^Uses (baby spinach|.*) .*you have/);
});
test("perishable dinners go early in the week, pantry and freezer ones later (PLAN-3)", () => {
  let early = 0, late = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const w = PL.planWeek(ctxOf(), { start: START, seed });
    const kit = w.nights.map(n => recOf(n.recipeId).ingredients.filter(i => !i.optional && foods.byId(i.foodId).perishable).length);
    early += kit.slice(0, 3).reduce((a, b) => a + b, 0); late += kit.slice(4).reduce((a, b) => a + b, 0);
  }
  assert.ok(early > late, `perishable foods: first 3 nights ${early}, last 3 nights ${late}`);
});
test("each dinner has a plain one-line reason (PLAN-5)", () => {
  const ctx = ctxOf({ pantry: pantryOf(["rice", "peas"]) });
  const d = PL.describe(ctx, PL.planWeek(ctx, { start: START, seed: 2 }));
  for (const n of d.nights) {
    assert.ok(n.reason.length > 5 && n.reason.length < 120, n.reason);
    assert.match(n.reason, /^[A-Z]/);
  }
  assert.ok(d.nights.some(n => /shares .* with (Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)/.test(n.reason)), d.nights.map(n => n.reason).join(" | "));
});
test("swap offers 3 to 5 alternatives, fewest new foods first; a swapped-in dinner counts as picked (PLAN-6, PLAN-13)", () => {
  const ctx = ctxOf();
  const w = PL.planWeek(ctx, { start: START, seed: 9 });
  const alts = PL.alternatives(ctx, w, 3);
  assert.ok(alts.length >= 3 && alts.length <= 5);
  for (let k = 1; k < alts.length; k++) assert.ok(alts[k].delta >= alts[k - 1].delta);
  assert.ok(alts.every(a => !w.nights.some(n => n.recipeId === a.recipeId)), "no repeats offered");
  assert.ok(alts.every(a => a.reason));
  const before = PL.describe(ctx, w).toBuy;
  const w2 = PL.swap(ctx, w, 3, alts[0].recipeId);
  assert.equal(w2.nights[3].recipeId, alts[0].recipeId); assert.equal(w2.nights[3].picked, true);
  assert.equal(PL.describe(ctx, w2).toBuy, before + alts[0].delta, "foods to buy updates by the shown amount");
  assert.equal(PL.reshuffle(ctx, w2, 77).nights[3].recipeId, alts[0].recipeId, "reshuffle keeps the swap");
});
test("swap alternatives respect the weeknight limit and the protein cap", () => {
  const ctx = ctxOf({ settings: fam({ weeknightMax: 25 }) });
  const w = PL.planWeek(ctx, { start: START, seed: 4 });
  const i = w.nights.findIndex(n => PL.isWeeknight(n.date));
  for (const a of PL.alternatives(ctx, w, i, 27)) assert.ok(recOf(a.recipeId).minutes <= 25);
});
test("leftovers: cook double only for small recipes; next day's lunch (PLAN-7)", () => {
  const small = Object.assign({}, recOf("crispyFish"), { id: "smallLeft", leftovers: true, servings: 4 });
  const ctx = ctxOf({ recipes: [...STARTER_RECIPES, small] });
  let w = PL.emptyWeek(START);
  w = PL.setPick(ctx, w, 0, "smallLeft"); w = PL.setPick(ctx, w, 1, "turkeyChili"); w = PL.setPick(ctx, w, 2, "crispyFish");
  const d = PL.describe(ctx, w);
  assert.equal(d.nights[0].cookDouble, true); assert.equal(d.nights[0].makesLeftovers, true);
  assert.equal(d.nights[1].cookDouble, false, "chili already makes 6"); assert.equal(d.nights[1].makesLeftovers, true);
  assert.equal(d.nights[2].makesLeftovers, false);
  assert.equal(d.nights[1].lunch, small.name); assert.equal(d.nights[2].lunch, "Mild turkey & bean chili"); assert.equal(d.nights[3].lunch, null);
  const buy = PL.foodsToBuy(ctx, w);
  assert.equal(buy.get("cod").find(e => e.recipeId === "smallLeft").double, true);
});
test("a dinner with no vegetable gets a simple side, one at home first (PLAN-10)", () => {
  const ctx = ctxOf({ pantry: pantryOf(["frozenBroccoli"]) });
  let w = PL.setPick(ctx, PL.emptyWeek(START), 1, "enchiladaBake");
  assert.equal(w.nights[1].side, "frozenBroccoli");
  assert.equal(PL.describe(ctx, w).nights[1].sideName, "Frozen broccoli");
  const ctx2 = ctxOf({ settings: fam({ avoid: ["frozenGreenBeans"] }) });
  w = PL.setPick(ctx2, PL.emptyWeek(START), 1, "enchiladaBake");
  assert.equal(w.nights[1].side, "frozenBroccoli", "an avoided side is never used");
  w = PL.setPick(ctx2, w, 1, "crispyFish");
  assert.equal(w.nights[1].side, null);
});
test("foods to buy: everything not marked Have, Low and Out included, merged per dinner (PLAN-13)", () => {
  const ctx = ctxOf({ pantry: [...pantryOf(["rice"]), ...pantryOf(["peas"], "low")] });
  let w = PL.setPick(ctx, PL.emptyWeek(START), 0, "crispyFish");
  w = PL.setPick(ctx, w, 1, "burritoBowls");
  const buy = PL.foodsToBuy(ctx, w);
  assert.ok(!buy.has("rice")); assert.ok(buy.has("peas"));
  assert.deepEqual(buy.get("lime").map(e => e.recipeId), ["burritoBowls"]);
  assert.equal(buy.get("butter").length, 1);
  assert.equal(PL.describe(ctx, w).toBuy, buy.size);
});
test("property check: random households and pantries never break a rule", () => {
  const r = (s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)(7);
  const allAlg = F.ALLERGENS.map(a => a.id);
  for (let k = 0; k < 150; k++) {
    const settings = fam({ allergies: allAlg.filter(() => r() < 0.12), avoid: FOOD_LIST.filter(() => r() < 0.01).map(f => f.id),
      diets: r() < 0.15 ? ["vegetarian"] : [], weeknightMax: [20, 30, 45][Math.floor(r() * 3)], children: r() < 0.5 ? [{ age: 2 }] : [] });
    const pantry = FOOD_LIST.filter(() => r() < 0.2).map(f => ({ foodId: f.id, status: ["have", "low", "out"][Math.floor(r() * 3)], staple: false }));
    const ratings = Object.fromEntries(STARTER_RECIPES.filter(() => r() < 0.2).map(x => [x.id, r() < 0.5 ? "fav" : "no"]));
    const ctx = ctxOf({ settings, pantry, ratings });
    let w = PL.planWeek(ctx, { start: START, seed: k + 1 });
    if (r() < 0.5) { const alts = PL.alternatives(ctx, w, 2); if (alts.length) w = PL.swap(ctx, w, 2, alts[0].recipeId); }
    const kinds = {};
    w.nights.forEach((n, i) => {
      if (!n.recipeId) return;
      const x = recOf(n.recipeId);
      const s = R.safety(x, foods, settings);
      assert.equal(s.blocked, null, `case ${k}: ${x.id} ${s.blocked}`);
      assert.ok(!s.noSafePrep);
      assert.notEqual(ratings[x.id], "no");
      if (PL.isWeeknight(n.date)) assert.ok(x.minutes <= settings.weeknightMax);
      kinds[x.kind] = (kinds[x.kind] || 0) + 1;
      if (n.side) assert.equal(P.blockedBy(foods.byId(n.side), settings), null);
    });
    assert.ok(Object.values(kinds).every(v => v <= 3));
    assert.equal(new Set(w.nights.filter(n => n.recipeId).map(n => n.recipeId)).size, w.nights.filter(n => n.recipeId).length);
    if (w.nights.some(n => !n.skip && !n.recipeId)) assert.equal(w.notes.length, 1, "an open night always explains itself");
  }
});
test("a plan is ready in well under 2 seconds with 100 recipes (APP-5)", () => {
  const many = [];
  for (let k = 0; k < 4; k++) for (const x of STARTER_RECIPES) many.push(Object.assign({}, x, { id: x.id + k }));
  const ctx = ctxOf({ recipes: many.slice(0, 100), pantry: pantryOf(FOOD_LIST.slice(0, 120).map(f => f.id)) });
  const t = Date.now();
  const w = PL.planWeek(ctx, { start: START, seed: 1 });
  PL.alternatives(ctx, w, 1); PL.describe(ctx, w);
  const ms = Date.now() - t;
  assert.ok(ms < 500, `${ms} ms`);
});

test("sides skip foods a child is too young for, and carry the toddler prep note (PLAN-9, PLAN-10)", () => {
  const w = { start: START, nights: PL.emptyWeek(START).nights.map((n, i) => i === 0 ? Object.assign({}, n, { recipeId: "enchiladaBake" }) : Object.assign({}, n, { skip: true })) };
  const home = ctxOf({ pantry: pantryOf(["babyCarrots"]) });
  assert.equal(PL.swap(home, w, 0, "enchiladaBake").nights[0].side, "babyCarrots", "a side at home comes first");
  const d = PL.describe(home, PL.swap(home, w, 0, "enchiladaBake")).nights[0];
  assert.equal(d.sideNote, "steam soft or cut into thin sticks");
  assert.equal(PL.describe(ctxOf({ pantry: home.pantry, settings: fam({ children: [] }) }), PL.swap(home, w, 0, "enchiladaBake")).nights[0].sideNote, null, "no toddler, no note");
  // If baby carrots were a food to avoid under 4, a 2-year-old's household never gets them as a side.
  const risky = F.createFoods(FOOD_LIST.map(f => f.id === "babyCarrots" ? Object.assign({}, f, { hazard: "avoid", avoidAge: 4 }) : f));
  const side = PL.swap(ctxOf({ foods: risky, pantry: home.pantry }), w, 0, "enchiladaBake").nights[0].side;
  assert.ok(side && side !== "babyCarrots", side);
  assert.equal(PL.swap(ctxOf({ foods: risky, pantry: home.pantry, settings: fam({ children: [{ age: 6 }] }) }), w, 0, "enchiladaBake").nights[0].side, "babyCarrots");
});
test("a dinner that breaks a rule added after planning says so plainly (PLAN-1, PLAN-9)", () => {
  const w = PL.planWeek(ctxOf(), { start: START, seed: 5 });
  const i = w.nights.findIndex(n => n.recipeId && recOf(n.recipeId).ingredients.some(x => x.foodId === "garlic" && !x.optional));
  const later = ctxOf({ settings: fam({ avoid: ["garlic"] }) });
  assert.match(PL.describe(later, w).nights[i].warn, /settings changed after this was planned/);
  const picked = PL.swap(later, w, i, w.nights[i].recipeId);
  assert.match(PL.describe(later, picked).nights[i].warn, /You picked it, so it stays/);
});

console.log("Shopping list");
const SH = require("./shopping.js");
const SHR = require("./share.js");
// Sat chili, Sun out, Mon bolognese, Tue fried rice (makes 4: cook double), Wed shakshuka, Thu enchiladas with a side, Fri stir-fry.
const weekOf = () => ({ start: START, nights: [["turkeyChili"], [null, true], ["turkeyBolognese"], ["friedRice"], ["shakshuka"], ["enchiladaBake", false, "frozenGreenBeans"], ["chickenStirFry"]]
  .map(([recipeId, skip, side], i) => ({ date: PL.addDays(START, i), skip: !!skip, recipeId, picked: false, side: side || null })) });
const shopPantry = () => [...pantryOf(["rice", "onion", "garlic", "cumin"]), { foodId: "soySauce", status: "low", staple: true }, { foodId: "wholeMilk", status: "out", staple: true },
  { foodId: "egg", status: "low", staple: false }];
const shopCtx = (o = {}) => ctxOf(Object.assign({ pantry: shopPantry() }, o));
const lineOf = (list, id) => list.items.find(i => i.foodId === id);
test("one line per food with each dinner's amount and day; Have foods left off (SHOP-1)", () => {
  const list = SH.buildList(shopCtx(), weekOf());
  assert.equal(SH.usesText(lineOf(list, "groundTurkey").uses), "1 lb Sat, 1 lb Mon");
  assert.ok(!lineOf(list, "rice") && !lineOf(list, "onion"), "Have foods aren't on the list");
  assert.equal(new Set(list.items.map(i => i.foodId)).size, list.items.length, "no food twice");
  assert.ok(!lineOf(list, "hotSauce"), "optional ingredients are left off");
  assert.ok(list.items.every(i => !i.checked));
});
test("a dinner cooked double shows ×2 on its amount (PLAN-7, SHOP-1)", () => {
  const list = SH.buildList(shopCtx(), weekOf());
  assert.equal(SH.usesText(lineOf(list, "egg").uses), "5 ×2 Tue, 8 Wed");
  assert.equal(SH.usesText(lineOf(list, "groundTurkey").uses).includes("×2"), false, "6-serving dinners aren't doubled");
});
test("a side is on the list as a side (PLAN-10)", () => {
  assert.equal(SH.usesText(lineOf(SH.buildList(shopCtx(), weekOf()), "frozenGreenBeans").uses), "side Thu");
});
test("staples that are Low or Out are added and labelled (SHOP-2)", () => {
  const list = SH.buildList(shopCtx(), weekOf());
  assert.equal(lineOf(list, "wholeMilk").staple, true); assert.deepEqual(lineOf(list, "wholeMilk").uses, []);
  assert.equal(lineOf(list, "soySauce").staple, true); assert.ok(lineOf(list, "soySauce").uses.length >= 2);
  const have = SH.buildList(shopCtx({ pantry: [{ foodId: "wholeMilk", status: "have", staple: true }] }), weekOf());
  assert.ok(!lineOf(have, "wholeMilk"), "a staple that's Have isn't added");
});
test("Check at home: Have foods in 2+ dinners or that go off fast; Need it moves them (SHOP-3)", () => {
  const ctx = shopCtx({ pantry: [...shopPantry(), ...pantryOf(["greenPepper"])] });
  const list = SH.buildList(ctx, weekOf());
  const home = list.home.map(h => h.foodId);
  assert.ok(home.includes("onion") && home.includes("garlic") && home.includes("cumin"), home.join());
  assert.ok(home.includes("greenPepper"), "perishable, one dinner");
  assert.ok(!home.includes("rice"), "rice: one dinner, keeps");
  const moved = SH.needIt(list, "onion");
  assert.ok(!moved.home.some(h => h.foodId === "onion"));
  assert.equal(lineOf(moved, "onion").need, true); assert.ok(lineOf(moved, "onion").uses.length >= 4);
});
test("grouped by aisle in shop order; checked items go to the bottom of their aisle (SHOP-4, SHOP-5)", () => {
  let list = SH.buildList(shopCtx(), weekOf());
  const groups = SH.groupList(list, foods);
  const order = F.AISLES.map(a => a.id);
  assert.deepEqual(groups.map(g => g.aisle), order.filter(a => groups.some(g => g.aisle === a)));
  assert.equal(groups[0].aisle, "produce");
  const first = groups[0].items[0].foodId;
  list = SH.checkOff(list, shopPantry(), first, true).list;
  const after = SH.groupList(list, foods)[0].items;
  assert.equal(after.at(-1).foodId, first);
  assert.ok(after.slice(0, -1).every(i => !i.checked));
});
test("checking off sets the pantry to Have, adding new foods; unchecking puts it back (SHOP-5, PAN-7)", () => {
  let list = SH.buildList(shopCtx(), weekOf()), pantry = shopPantry();
  ({ list, pantry } = SH.checkOff(list, pantry, "groundTurkey", true));
  assert.deepEqual(pantry.find(i => i.foodId === "groundTurkey"), { foodId: "groundTurkey", status: "have", staple: false });
  ({ list, pantry } = SH.checkOff(list, pantry, "soySauce", true));
  assert.equal(pantry.find(i => i.foodId === "soySauce").status, "have");
  ({ list, pantry } = SH.checkOff(list, pantry, "groundTurkey", false));
  assert.ok(!pantry.some(i => i.foodId === "groundTurkey"), "a food the pantry didn't have is taken off again");
  ({ list, pantry } = SH.checkOff(list, pantry, "soySauce", false));
  assert.equal(pantry.find(i => i.foodId === "soySauce").status, "low");
  assert.equal(pantry.find(i => i.foodId === "soySauce").staple, true);
  assert.ok(!lineOf(list, "soySauce").was);
});
test("extra items by hand; adding a Check at home food moves it instead (SHOP-6)", () => {
  let list = SH.buildList(shopCtx(), weekOf());
  list = SH.addExtra(list, "yogurt");
  assert.deepEqual(lineOf(list, "yogurt"), { foodId: "yogurt", uses: [], extra: true, checked: false });
  assert.equal(SH.addExtra(list, "yogurt"), list, "already on the list");
  list = SH.addExtra(list, "onion");
  assert.equal(lineOf(list, "onion").need, true); assert.ok(!lineOf(list, "onion").extra);
  assert.ok(!lineOf(SH.removeExtra(list, "yogurt"), "yogurt"));
  assert.ok(lineOf(SH.removeExtra(list, "groundTurkey"), "groundTurkey"), "a dinner's food can't be removed");
});
test("Refresh rebuilds the list, keeping checked and hand-added items (SHOP-9)", () => {
  let list = SH.buildList(shopCtx(), weekOf()), pantry = shopPantry();
  ({ list, pantry } = SH.checkOff(list, pantry, "groundTurkey", true));
  list = SH.addExtra(list, "yogurt");
  list = SH.needIt(list, "onion");
  // Change the plan: Friday becomes pot roast, and someone found the cheddar at home.
  const w = weekOf(); w.nights[6].recipeId = "potRoast";
  assert.ok(SH.isStale(list, w)); assert.ok(!SH.isStale(list, weekOf()));
  pantry = [...pantry, ...pantryOf(["cheddar"])];
  const fresh = SH.buildList(shopCtx({ pantry }), w, list);
  assert.equal(lineOf(fresh, "groundTurkey").checked, true, "checked kept even though the pantry now has it");
  assert.equal(lineOf(fresh, "groundTurkey").was, "none");
  assert.ok(lineOf(fresh, "yogurt").extra, "hand-added kept");
  assert.ok(lineOf(fresh, "onion").need, "Need it kept");
  assert.ok(!lineOf(fresh, "chickenThighs"), "Friday's stir-fry foods are gone");
  assert.ok(lineOf(fresh, "chuckRoast"), "pot roast foods are added");
  assert.ok(!lineOf(fresh, "cheddar"), "foods now at home drop off");
  assert.ok(!SH.isStale(fresh, w));
});
test("Done shopping lists what's left and the dinners that needed it (SHOP-7)", () => {
  let list = SH.buildList(shopCtx(), weekOf()), pantry = shopPantry();
  for (const i of list.items) if (i.foodId !== "pita" && i.foodId !== "wholeMilk") ({ list, pantry } = SH.checkOff(list, pantry, i.foodId, true));
  const left = SH.leftOver(list, STARTER_RECIPES);
  assert.deepEqual(left.items.map(i => i.foodId).sort(), ["pita", "wholeMilk"]);
  assert.deepEqual(left.nights, [{ date: "2026-12-16", recipeId: "shakshuka", foods: ["pita"] }]);
});
test("the list as plain text, by aisle, only what's left to buy (SHOP-8)", () => {
  let list = SH.buildList(shopCtx(), weekOf());
  list = SH.checkOff(list, shopPantry(), "groundTurkey", true).list;
  const t = SH.toText(list, foods, "Shopping list for Sat Dec 12");
  assert.ok(t.startsWith("Shopping list for Sat Dec 12\n\nPRODUCE\n- "));
  assert.match(t, /- Eggs \(5 ×2 Tue, 8 Wed\)/);
  assert.match(t, /- Whole milk \(Staple\)/);
  assert.ok(!t.includes("Ground turkey"), "checked items left off");
});
test("a share link carries the list and reads back the same; a full week stays short (SHOP-8)", () => {
  const list = SH.addExtra(SH.buildList(ctxOf(), PL.planWeek(ctxOf(), { start: START, seed: 3 })), "yogurt");
  const data = SH.shareData(list, foods, "Shopping list for Sat Dec 12");
  const code = SHR.encodeShare(data);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(SHR.decodeShare(code), data);
  assert.ok(code.length < 4000, `${code.length} characters`);
  assert.equal(data.g.reduce((n, g) => n + g[1].length, 0), list.items.length);
  const odd = { t: "Crème fraîche ×2 — ½ cup 🍋", g: [["Dairy & Eggs", [["Crème fraîche", "½ cup ×2 Tue"]]]] };
  assert.deepEqual(SHR.decodeShare(SHR.encodeShare(odd)), odd);
});
test("a damaged share link gives a plain message (SHOP-8)", () => {
  const good = SHR.encodeShare({ t: "x", g: [["Produce", [["Carrots"]]]] });
  for (const bad of ["", "abc", good.slice(0, -6), SHR.encodeShare({ t: 5, g: [] }), Buffer.from('{"v":1,"t":"x","g":[["P",[[1]]]]}').toString("base64url")])
    assert.throws(() => SHR.decodeShare(bad), /incomplete or damaged/);
});
test("schema 1 data moves to schema 2 with no list and no shared list", () => {
  const st = St.migrate({ schema: 1, settings: { setupDone: true }, plan: { start: START, nights: [] } });
  assert.equal(st.schema, St.SCHEMA); assert.equal(st.list, null); assert.equal(st.shared, null);
  assert.deepEqual(st.plan, { start: START, nights: [] });
});

console.log("Through the week");
const W = require("./week.js");
// weekOf(): Sat 12 chili, Sun 13 out, Mon 14 bolognese, Tue 15 fried rice, Wed 16 shakshuka, Thu 17 enchiladas, Fri 18 stir-fry.
test("today's dinner is found only inside the week (PLAN-14)", () => {
  assert.equal(W.todayIndex(weekOf(), "2026-12-15"), 3);
  assert.equal(W.todayIndex(weekOf(), "2026-12-11"), -1);
  assert.equal(W.todayIndex(weekOf(), "2026-12-19"), -1);
  assert.equal(W.todayIndex(null, "2026-12-15"), -1);
});
test("moving a dinner swaps it with the other night, and both count as picked (PLAN-14)", () => {
  const w = W.moveDinner(weekOf(), 2, 4);
  assert.equal(w.nights[2].recipeId, "shakshuka"); assert.equal(w.nights[4].recipeId, "turkeyBolognese");
  assert.ok(w.nights[2].picked && w.nights[4].picked);
  assert.equal(w.nights[2].date, "2026-12-14", "dates stay put");
  const toOut = W.moveDinner(weekOf(), 5, 1);
  assert.equal(toOut.nights[1].recipeId, "enchiladaBake"); assert.equal(toOut.nights[1].side, "frozenGreenBeans"); assert.equal(toOut.nights[1].skip, false);
  assert.equal(toOut.nights[5].skip, true); assert.equal(toOut.nights[5].recipeId, null);
  assert.equal(W.moveDinner(weekOf(), 2, 2).nights[2].picked, false);
});
test("a shuffle mid-week keeps the dinners already eaten", () => {
  const w = W.lockPast(weekOf(), "2026-12-15");
  assert.deepEqual(w.nights.map(n => !!n.picked), [true, false, true, false, false, false, false]);
  const again = PL.reshuffle(ctxOf(), w, 99);
  assert.equal(again.nights[0].recipeId, "turkeyChili"); assert.equal(again.nights[2].recipeId, "turkeyBolognese");
});
test("Thaw tonight: the day before a dinner whose meat is in the freezer (PLAN-15)", () => {
  const frozen = [{ foodId: "groundTurkey", status: "have", staple: false, spot: "freezer" }, { foodId: "chickenBreast", status: "have", staple: false }];
  const ctx = ctxOf({ pantry: frozen });
  assert.deepEqual(W.thawTonight(ctx, weekOf(), "2026-12-13"), [{ date: "2026-12-14", recipeId: "turkeyBolognese", foods: ["groundTurkey"] }]);
  assert.deepEqual(W.thawTonight(ctx, weekOf(), "2026-12-14"), [], "Tuesday has no frozen meat");
  assert.deepEqual(W.thawTonight(ctx, weekOf(), "2026-12-16"), [], "chicken breasts kept in the fridge");
  assert.deepEqual(W.thawTonight(ctx, weekOf(), "2026-12-18"), [], "the week is over tomorrow");
  const out = ctxOf({ pantry: [Object.assign({}, frozen[0], { status: "out" })] });
  assert.deepEqual(W.thawTonight(out, weekOf(), "2026-12-13"), [], "none left in the freezer");
  const skipped = weekOf(); skipped.nights[2].skip = true;
  assert.deepEqual(W.thawTonight(ctx, skipped, "2026-12-13"), [], "not cooking tomorrow");
});
test("the day after a dinner, ask about its ingredients in the pantry; dismissing ends it (PAN-8)", () => {
  const ctx = ctxOf({ pantry: pantryOf(["groundTurkey", "spaghetti", "parmesan", "cumin", "rice"]) });
  assert.deepEqual(W.checkIn(ctx, weekOf(), "2026-12-15"), { date: "2026-12-14", recipeId: "turkeyBolognese", foods: ["spaghetti", "groundTurkey", "parmesan"] });
  assert.equal(W.checkIn(ctx, weekOf(), "2026-12-14"), null, "Sunday was a night off");
  assert.equal(W.checkIn(ctx, weekOf(), "2026-12-12"), null, "the week hadn't started");
  assert.equal(W.checkIn(ctxOf({ pantry: pantryOf(["cumin"]) }), weekOf(), "2026-12-13"), null, "spices aren't asked about");
  const seen = W.seeCheckIn(weekOf(), "2026-12-14");
  assert.equal(W.checkIn(ctx, seen, "2026-12-15"), null);
  assert.deepEqual(W.seeCheckIn(seen, "2026-12-14").seen, ["2026-12-14"]);
});
test("a backup reminder after 14 days without one; Not now puts it off (APP-4)", () => {
  const day = 864e5, t0 = Date.UTC(2026, 11, 1);
  const st = o => Object.assign({ settings: { setupDone: true }, createdAt: t0, lastBackupAt: null, backupSnoozeUntil: null }, o);
  assert.equal(W.backupDue(st(), t0 + 13 * day), 0);
  assert.equal(W.backupDue(st(), t0 + 14 * day), 14);
  assert.equal(W.backupDue(st({ lastBackupAt: t0 + 10 * day }), t0 + 20 * day), 0);
  assert.equal(W.backupDue(st({ lastBackupAt: t0 + 10 * day }), t0 + 24 * day + 5), 14);
  assert.equal(W.backupDue(st({ backupSnoozeUntil: t0 + 17 * day }), t0 + 16 * day), 0);
  assert.equal(W.backupDue(st({ backupSnoozeUntil: t0 + 17 * day }), t0 + 18 * day), 18);
  assert.equal(W.backupDue(st({ settings: { setupDone: false } }), t0 + 30 * day), 0, "not during setup");
});

console.log("App files");
test("the version number matches in sw.js, index.html and app.js", () => {
  const sw = read("sw.js").match(/const CACHE = "meal-planner-v(\d+)"/)[1];
  const html = read("index.html").match(/<meta name="app-version" content="(\d+)">/)[1];
  const app = read("app.js").match(/const APP_VERSION = "(\d+)"/)[1];
  assert.equal(html, sw, "index.html vs sw.js"); assert.equal(app, sw, "app.js vs sw.js");
});
test("every app file is in the offline cache list, and every listed file exists", () => {
  const shell = JSON.parse("[" + read("sw.js").match(/const SHELL = \[([\s\S]*?)\];/)[1].replace(/'/g, '"') + "]");
  const scripts = [...read("index.html").matchAll(/<script src="([^"]+)"/g)].map(m => "./" + m[1]);
  for (const s of scripts) assert.ok(shell.includes(s), `${s} missing from SHELL in sw.js`);
  for (const f of shell) if (f !== "./") assert.ok(fs.existsSync(path.join(__dirname, f)), `${f} listed in sw.js but missing`);
  const manifest = JSON.parse(read("manifest.webmanifest"));
  for (const i of manifest.icons) assert.ok(shell.includes("./" + i.src), `${i.src} missing from SHELL`);
});
test("app.js checks for every helper file index.html loads", () => {
  const scripts = [...read("index.html").matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).filter(s => s !== "app.js");
  const need = read("app.js").match(/const need = \{([^}]*)\}/)[1];
  for (const s of scripts) assert.ok(need.includes(`"${s}"`), `${s} not in app.js's start-up check`);
});
test("no two functions or names in app.js share a name (a later one would silently replace the first)", () => {
  const names = [...read("app.js").matchAll(/^(?:async )?function (\w+)|^(?:const|let) (\w+) =/gm)].map(m => m[1] || m[2]);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(dup, [], "used twice: " + dup.join(", "));
});

console.log(failed ? `\n${failed} of ${count} tests failed.` : `\nAll ${count} tests passed.`);
process.exit(failed ? 1 : 0);
