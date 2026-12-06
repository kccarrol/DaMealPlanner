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

console.log(failed ? `\n${failed} of ${count} tests failed.` : `\nAll ${count} tests passed.`);
process.exit(failed ? 1 : 0);
