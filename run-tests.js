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
