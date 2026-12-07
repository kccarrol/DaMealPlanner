/* Meal Planner: saved data (APP-3) and backups (APP-4).
   Everything the family enters is one JSON record in localStorage under KEY. It is small
   (a few hundred foods and recipes), so it is read once at start and written after each change.

   State, schema 3:
     { schema, createdAt, lastBackupAt, backupSnoozeUntil (time, "Not now" on the backup reminder, or null),
       settings: { adults, children: [{ age }], allergies: [allergen id], diets: ["vegetarian"?], avoid: [food id],
                   shopDay (0 Sun … 6 Sat), weeknightMax (minutes), setupDone },
       pantry: [{ foodId, status: "have"|"low"|"out", staple }],
       customFoods: [food, as in foodList.js, plus custom: true],
       recipes: [], ratings: { recipeId: "fav"|"ok"|"no" },
       plan: the week, or null (shape at the top of planner.js and in CLAUDE.md),
       list: the shopping list, or null (shape at the top of shopping.js),
       shared: a list someone shared with this phone, or null: { t, g, checked: ["group.line"], at } }

   Changing the shape: bump SCHEMA and add a step to MIGRATIONS that turns schema N-1 into N.
   Old phones and old backup files then load through every step in turn. Never drop fields a
   family may have filled in.

   createStore(storage, now?) -> { load(), save(state), KEY }
     load() -> { state, notice? }. Damaged data is set aside under a dated key, never deleted.
   makeBackup(state, appVersion, now?) -> JSON text for a backup file
   readBackup(text) -> state (migrated), or throws an Error with a plain-language message
   backupFileName(date) -> "meal-planner-backup-2026-12-06.json" */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MP = Object.assign(root.MP || {}, factory());
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

const KEY = "meal-planner-data";
const SCHEMA = 3;
const BACKUP_APP = "meal-planner";

function freshState(now = Date.now()) {
  return {
    schema: SCHEMA,
    createdAt: now,
    lastBackupAt: null,
    backupSnoozeUntil: null,
    settings: { adults: 2, children: [{ age: 2 }], allergies: [], diets: [], avoid: [], shopDay: 6, weeknightMax: 45, setupDone: false },
    pantry: [],
    customFoods: [],
    recipes: [],
    ratings: {},
    plan: null,
    list: null,
    shared: null
  };
}

// MIGRATIONS[n] turns a schema-n record into schema n+1.
const MIGRATIONS = {
  // 2 (version 5): the shopping list is built and a shared list can be kept. Schema 1 never saved a list.
  1: d => Object.assign({}, d, { schema: 2, list: null, shared: null }),
  // 3 (version 6): the backup reminder can be put off. A plan may also carry seen: [dates] (PAN-8).
  2: d => Object.assign({}, d, { schema: 3, backupSnoozeUntil: null })
};

function migrate(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("This isn't Meal Planner data.");
  const from = data.schema;
  if (!Number.isInteger(from) || from < 1) throw new Error("This isn't Meal Planner data.");
  if (from > SCHEMA) throw new Error("This was saved by a newer version of the app. Update the app, then try again.");
  let d = data;
  for (let v = from; v < SCHEMA; v++) d = MIGRATIONS[v](d);
  // Fill anything missing with defaults, so a partly filled record still works.
  const base = freshState(d.createdAt || Date.now());
  const out = Object.assign({}, base, d, { schema: SCHEMA });
  out.settings = Object.assign({}, base.settings, d.settings || {});
  for (const k of ["pantry", "customFoods", "recipes"]) if (!Array.isArray(out[k])) out[k] = [];
  if (!out.ratings || typeof out.ratings !== "object" || Array.isArray(out.ratings)) out.ratings = {};
  return out;
}

const pad = n => String(n).padStart(2, "0");
const dayStamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function createStore(storage, now = () => Date.now()) {
  // Data saved by a newer version of the app is never overwritten by an older one: the app shows
  // a message and doesn't save until it has updated.
  let locked = false;
  function load() {
    let raw = null;
    try { raw = storage.getItem(KEY); } catch (e) { return { state: freshState(now()), notice: "This phone isn't letting the app save. Check the browser isn't in private mode." }; }
    if (raw == null) return { state: freshState(now()) };
    let parsed;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = undefined; }
    if (parsed && Number.isInteger(parsed.schema) && parsed.schema > SCHEMA) {
      locked = true;
      return { state: freshState(now()), notice: "Your data was saved by a newer version of the app. Close the app fully and open it again to update it. Nothing has been changed." };
    }
    try { return { state: migrate(parsed === undefined ? JSON.parse(raw) : parsed) }; }
    catch (e) {
      // Keep the damaged copy so it can still be rescued, and start with a clean record.
      const aside = `${KEY}-damaged-${dayStamp(new Date(now()))}-${now()}`;
      try { storage.setItem(aside, raw); } catch (e2) { /* nothing more we can do */ }
      return { state: freshState(now()), notice: "Your saved data couldn't be read, so the app started fresh. If you have a backup file, restore it in Settings." };
    }
  }
  function save(state) {
    if (locked) throw new Error("Nothing was saved: this copy of the app is older than your data. Close the app fully and open it again to update it.");
    try { storage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { throw new Error("Couldn't save: the phone's storage for this app is full. Export a backup, then free some space."); }
  }
  return { load, save, KEY };
}

function makeBackup(state, appVersion, now = Date.now()) {
  return JSON.stringify({ app: BACKUP_APP, kind: "backup", appVersion: String(appVersion), exportedAt: new Date(now).toISOString(), data: state }, null, 1);
}

function readBackup(text) {
  let file;
  try { file = JSON.parse(text); }
  catch (e) { throw new Error("This file isn't a Meal Planner backup. Pick the .json file the app exported."); }
  if (!file || file.app !== BACKUP_APP || file.kind !== "backup" || !file.data) throw new Error("This file isn't a Meal Planner backup. Pick the .json file the app exported.");
  return migrate(file.data);
}

const backupFileName = (date = new Date()) => `meal-planner-backup-${dayStamp(date)}.json`;

return { STORE_KEY: KEY, SCHEMA, freshState, migrate, createStore, makeBackup, readBackup, backupFileName };
});
