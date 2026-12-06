/* Meal Planner: plan a week of family dinners that share ingredients.
   Sections: helpers, start-up checks, data, pages and navigation, settings, app shell.
   The food list, its lookups and the saved-data rules live in foodList.js, foods.js and
   store.js, which load first and add themselves to window.MP. */
(function () {
"use strict";

/* ========== Helpers ========== */
const $ = id => document.getElementById(id);
const MP = window.MP;

/* ========== Start-up checks ========== */
// Must match <meta name="app-version"> in index.html and the cache name in sw.js.
const APP_VERSION = "2";
{
  const page = document.querySelector('meta[name="app-version"]');
  if (!page || page.content !== APP_VERSION) throw new Error(`index.html and app.js are from different versions (${page ? page.content : "older"} and ${APP_VERSION}).`);
  // Each helper file must have loaded; name the first one that didn't.
  const need = { "foodList.js": "FOOD_LIST", "foods.js": "createFoods", "store.js": "createStore", "pantry.js": "addItem" };
  for (const f in need) if (!MP || !MP[need[f]]) throw new Error(`The file ${f} is missing or out of date.`);
}

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2200);
}
function showNotice(msg) { $("noticeText").textContent = msg; $("noticeBanner").hidden = false; }
$("noticeClose").addEventListener("click", () => { $("noticeBanner").hidden = true; });

// A yes/no question in a bottom sheet. Resolves true when the person taps the yes button.
function confirmBox(title, text, yesLabel) {
  const d = $("confirmDlg");
  $("confirmTitle").textContent = title; $("confirmText").textContent = text; $("confirmYes").textContent = yesLabel;
  return new Promise(resolve => {
    d.addEventListener("close", () => resolve(d.returnValue === "yes"), { once: true });
    d.returnValue = ""; d.showModal();
  });
}

const fmtDay = (ms, opts = { weekday: "long", month: "long", day: "numeric" }) => new Date(ms).toLocaleDateString(undefined, opts);

/* ========== Data ========== */
const store = MP.createStore(window.localStorage);
let S;   // the family's saved state
{
  const r = store.load();
  S = r.state;
  if (r.notice) showNotice(r.notice);
}
const foods = MP.createFoods(MP.FOOD_LIST, S.customFoods);

// Write the state after a change. Returns false (after telling the person) if it couldn't save.
function save() {
  try { store.save(S); return true; }
  catch (e) { showNotice(e.message); return false; }
}

// Ask the phone to keep this app's data even when space runs low (installed apps usually get it).
const persisted = (navigator.storage && navigator.storage.persist) ? navigator.storage.persisted()
  .then(p => p || navigator.storage.persist()).catch(() => false) : Promise.resolve(false);

/* ========== Pages and navigation ========== */
// Tabs replace each other, so the phone's back gesture leaves the app rather than walking the tabs.
// Settings and Common foods sit on top of a tab: Back (or the back gesture) returns to that tab.
// First-time setup (SET-6) shows until it's finished, with no tabs.
const TABS = ["plan", "shop", "pantry", "recipes"];
const OVER = ["settings", "pick"];
const PAGES = [...TABS, ...OVER, "setup"];
const TITLES = { plan: "This week", shop: "Shopping list", pantry: "Pantry", recipes: "Recipes", settings: "Settings", pick: "Common foods", setup: "Welcome" };
let page = "plan";
const pageFromHash = () => {
  if (!S.settings.setupDone) return "setup";
  const h = location.hash.slice(1);
  return PAGES.includes(h) && h !== "setup" ? h : "plan";
};

if ("scrollRestoration" in history) history.scrollRestoration = "manual";
function showPage(name, focus = true) {
  page = name;
  for (const p of PAGES) $("scr-" + p).hidden = p !== name;
  const under = OVER.includes(name) ? ((history.state && history.state.from) || "plan") : name;
  document.querySelectorAll("[data-tab]").forEach(t => {
    if (t.dataset.tab === under) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
  });
  const tabs = name !== "setup" && name !== "pick";
  $("tabbar").hidden = !tabs; document.body.classList.toggle("no-tabs", !tabs);
  $("settingsBtn").hidden = !TABS.includes(name);
  document.title = name === "plan" ? "Meal Planner" : `${TITLES[name]} · Meal Planner`;
  window.scrollTo(0, 0);
  if (ENTER[name]) ENTER[name]();
  const h1 = $("scr-" + name).querySelector("h1");
  if (focus && h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
}
function go(name) {
  if (OVER.includes(name)) {
    if (page === name) return;
    const from = TABS.includes(page) ? page : ((history.state && history.state.from) || "plan");
    if (OVER.includes(page)) history.replaceState({ page: name, from }, "", "#" + name);
    else history.pushState({ page: name, from }, "", "#" + name);
  } else {
    history.replaceState({ page: name }, "", name === "plan" || name === "setup" ? location.pathname : "#" + name);
  }
  showPage(name);
}
function back() {
  if (history.state && history.state.from) history.back();
  else go("plan");
}
window.addEventListener("popstate", () => showPage(pageFromHash()));
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]");
  if (g) { go(g.dataset.go); return; }
  const t = e.target.closest("[data-tab]");
  if (t) {
    // From Settings, a tab leaves Settings: drop it from history first so Back doesn't return to it.
    if (OVER.includes(page) && history.state && history.state.from) {
      const name = t.dataset.tab;
      window.addEventListener("popstate", () => go(name), { once: true });
      history.back();
      return;
    }
    go(t.dataset.tab);
    return;
  }
  if (e.target.closest("[data-back]")) { back(); return; }
  const a = e.target.closest("[data-act]");
  if (a && ACT[a.dataset.act]) ACT[a.dataset.act](a, e);
});
document.addEventListener("input", e => {
  const i = e.target.closest("[data-input]");
  if (i && INPUT[i.dataset.input]) INPUT[i.dataset.input](i, e);
});
document.addEventListener("change", e => {
  const i = e.target.closest("[data-change]");
  if (i && INPUT[i.dataset.change]) INPUT[i.dataset.change](i, e);
});

// Click and input handlers, keyed by data-act / data-input; each section below adds its own.
const ACT = {};
const INPUT = {};
const ENTER = {
  pantry: drawPantry,
  pick: () => drawPicker($("pickBody")),
  setup: drawSetup,
  settings() { drawSettings(); drawEditors(); }
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const nameOf = id => { const f = foods.byId(id); return f ? f.name : "Unknown food"; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/* ========== Household settings editors (SET-1 to SET-5) ========== */
// Each editor draws into a container and is used both by first-time setup and by Settings.
// A change saves at once and redraws whatever editors are on screen.
function stepper(label, value, act, min, max, extra = "", hint = "") {
  return `<div class="stepper"><span class="field"><span class="lbl">${label}</span>${hint ? `<span class="hint">${hint}</span>` : ""}</span>
    <span class="ctl"><button type="button" data-act="${act}" data-d="-1" ${extra} aria-label="${label}: less" ${value <= min ? "disabled" : ""}>−</button>
    <output aria-live="polite">${value}</output>
    <button type="button" data-act="${act}" data-d="1" ${extra} aria-label="${label}: more" ${value >= max ? "disabled" : ""}>+</button></span></div>`;
}
function drawHousehold(el) {
  const st = S.settings, L = MP.LIMITS;
  el.innerHTML = stepper("Adults", st.adults, "adults", L.adults[0], L.adults[1]) +
    st.children.map((c, i) => `<div class="child">${stepper(`Child ${i + 1}, age`, c.age, "age", L.childAge[0], L.childAge[1], `data-i="${i}"`, c.age < 4 ? "Gets toddler prep notes" : "")}
      <button class="linkbtn" type="button" data-act="child-rm" data-i="${i}" aria-label="Remove child ${i + 1}">Remove</button></div>`).join("") +
    (st.children.length < L.children[1] ? `<button class="linkbtn" type="button" data-act="child-add">+ Add a child</button>` : "") +
    `<p class="hint muted">Count everyone who eats the family dinner. A baby who isn't eating dinner yet doesn't count.</p>`;
}
function drawAllergies(el) {
  const st = S.settings, has = id => st.allergies.includes(id);
  const nutFree = MP.NUT_FREE.every(has);
  el.innerHTML = `<div class="field"><span class="lbl">Allergies</span><span class="hint">Hard rules for the whole household: the planner never picks a dinner with these.</span>
    <div class="toggles" role="group" aria-label="Allergies">
      <button class="tog" type="button" data-act="nutfree" aria-pressed="${nutFree}">Nut-free</button>
      ${MP.ALLERGENS.map(a => `<button class="tog" type="button" data-act="alg" data-v="${a.id}" aria-pressed="${has(a.id)}">${a.label}</button>`).join("")}
    </div><span class="hint">Nut-free means no peanuts and no tree nuts.</span></div>
    <div class="field"><span class="lbl">Diet</span>
    <div class="toggles">${MP.DIETS.map(d => `<button class="tog" type="button" data-act="diet" data-v="${d.id}" aria-pressed="${st.diets.includes(d.id)}">${d.label}</button>`).join("")}</div>
    <span class="hint">${MP.DIETS.map(d => `${d.label}: ${d.hint.toLowerCase()}.`).join(" ")}</span></div>`;
}
function drawAvoid(el) {
  if (!el.querySelector("[data-input=avoid]")) {
    el.innerHTML = `<label class="field"><span class="lbl">Foods you don't want in dinners</span>
      <input class="text" type="search" data-input="avoid" placeholder="Type a food, like mushrooms" autocomplete="off" enterkeyhint="done"></label>
      <div class="sugg" data-role="avoid-sugg"></div><div class="toggles" data-role="avoid-list"></div>`;
  }
  const list = el.querySelector("[data-role=avoid-list]");
  const ids = S.settings.avoid;
  list.innerHTML = ids.length ? ids.map(id => `<button class="tog" type="button" data-act="avoid-rm" data-id="${esc(id)}" aria-label="Remove ${esc(nameOf(id))}">${esc(nameOf(id))} <span class="x" aria-hidden="true">×</span></button>`).join("")
    : `<span class="hint muted">None yet.</span>`;
}
function drawWeek(el) {
  const st = S.settings, L = MP.LIMITS;
  el.innerHTML = `<label class="field"><span class="lbl">Shopping day</span><span class="hint">Your plan week starts on this day.</span>
    <select class="text" data-change="shopday">${MP.DAYS.map((d, i) => `<option value="${i}" ${i === st.shopDay ? "selected" : ""}>${d}</option>`).join("")}</select></label>` +
    stepper("Weeknight cooking time", st.weeknightMax, "wkmax", L.weeknightMax[0], L.weeknightMax[1], "", "Most hands-on minutes for a Monday to Friday dinner");
}
const EDITORS = [["setHousehold", drawHousehold], ["setAllergies", drawAllergies], ["setAvoid", drawAvoid], ["setWeek", drawWeek],
  ["setupHousehold", drawHousehold], ["setupAllergies", drawAllergies], ["setupAvoid", drawAvoid]];
function drawEditors() { for (const [id, fn] of EDITORS) { const el = $(id); if (el && el.offsetParent !== null) fn(el); } }
function changeSettings(fn) { fn(S.settings); save(); drawEditors(); }

// Keep focus on the button that was tapped after a redraw (the redraw replaces it).
function keepFocus(a, fn) {
  const sel = ["act", "v", "i", "d", "id"].map(k => a.dataset[k] != null ? `[data-${k}="${CSS.escape(a.dataset[k])}"]` : "").join("");
  const box = a.closest("[id]");
  fn();
  const again = box && box.querySelector(sel);
  if (again && !again.disabled) again.focus(); else if (box) { const any = box.querySelector(`[data-act="${a.dataset.act}"]:not(:disabled)`); if (any) any.focus(); }
}
const clampS = (v, k) => MP.clampSetting(v, MP.LIMITS[k]);
ACT.adults = a => keepFocus(a, () => changeSettings(st => { st.adults = clampS(st.adults + +a.dataset.d, "adults"); }));
ACT.age = a => keepFocus(a, () => changeSettings(st => { const c = st.children[+a.dataset.i]; c.age = clampS(c.age + +a.dataset.d, "childAge"); }));
ACT["child-add"] = a => keepFocus(a, () => changeSettings(st => { st.children.push({ age: 2 }); }));
ACT["child-rm"] = a => changeSettings(st => { st.children.splice(+a.dataset.i, 1); });
ACT.wkmax = a => keepFocus(a, () => changeSettings(st => { st.weeknightMax = clampS(st.weeknightMax + 5 * a.dataset.d, "weeknightMax"); }));
INPUT.shopday = i => changeSettings(st => { st.shopDay = Math.max(0, Math.min(6, +i.value)); });
ACT.alg = a => keepFocus(a, () => changeSettings(st => {
  const v = a.dataset.v;
  st.allergies = st.allergies.includes(v) ? st.allergies.filter(x => x !== v) : [...st.allergies, v];
}));
ACT.nutfree = a => keepFocus(a, () => changeSettings(st => {
  const on = MP.NUT_FREE.every(x => st.allergies.includes(x));
  st.allergies = on ? st.allergies.filter(x => !MP.NUT_FREE.includes(x)) : [...new Set([...st.allergies, ...MP.NUT_FREE])];
}));
ACT.diet = a => keepFocus(a, () => changeSettings(st => {
  const v = a.dataset.v;
  st.diets = st.diets.includes(v) ? st.diets.filter(x => x !== v) : [...st.diets, v];
}));
INPUT.avoid = i => {
  const box = i.closest(".page") || document;
  const out = box.querySelector("[data-role=avoid-sugg]");
  const hits = foods.search(i.value, { limit: 6, exclude: new Set(S.settings.avoid) });
  out.innerHTML = hits.map(f => `<button type="button" data-act="avoid-add" data-id="${esc(f.id)}"><span><b>${esc(f.name)}</b></span></button>`).join("");
  if (i.value.trim() && !hits.length) out.innerHTML = `<button type="button" disabled><span><small>No food by that name in the food list.</small></span></button>`;
};
ACT["avoid-add"] = a => {
  const box = a.closest(".page");
  changeSettings(st => { if (!st.avoid.includes(a.dataset.id)) st.avoid.push(a.dataset.id); });
  const i = box.querySelector("[data-input=avoid]");
  i.value = ""; box.querySelector("[data-role=avoid-sugg]").innerHTML = ""; i.focus();
};
ACT["avoid-rm"] = a => changeSettings(st => { st.avoid = st.avoid.filter(x => x !== a.dataset.id); });

/* ========== Common foods picker (PAN-9) ========== */
const PICK = new Set();
function drawPicker(el) {
  const inPantry = new Set(S.pantry.map(i => i.foodId));
  el.innerHTML = MP.SPOTS.map(s => `<div class="field"><h2>${s.label}</h2><div class="toggles" role="group" aria-label="${s.label}">` +
    MP.COMMON_FOODS[s.id].map(id => {
      const have = inPantry.has(id);
      return `<button class="tog" type="button" data-act="pick" data-id="${id}" aria-pressed="${have || PICK.has(id)}" ${have ? 'disabled title="Already in your pantry"' : ""}>${esc(nameOf(id))}</button>`;
    }).join("") + `</div></div>`).join("");
  const n = PICK.size;
  if ($("pickSave")) { $("pickSave").textContent = n ? `Add ${plural(n, "food")} to pantry` : "Add to pantry"; $("pickSave").disabled = !n; }
}
ACT.pick = a => {
  const id = a.dataset.id;
  if (PICK.has(id)) PICK.delete(id); else PICK.add(id);
  a.setAttribute("aria-pressed", PICK.has(id));
  const n = PICK.size;
  $("pickSave").textContent = n ? `Add ${plural(n, "food")} to pantry` : "Add to pantry"; $("pickSave").disabled = !n;
};
function savePicks() {
  const n = PICK.size;
  for (const id of PICK) S.pantry = MP.addItem(S.pantry, id, "have");
  PICK.clear();
  return n;
}
ACT["pick-save"] = () => { const n = savePicks(); save(); back(); if (n) toast(`Added ${plural(n, "food")}`); };

/* ========== First-time setup (SET-6) ========== */
// Three steps: household, allergies and avoided foods, tap-to-select pantry.
let setupStep = 1;
const SETUP = {
  1: { title: "Who's eating dinner?", lead: "This sets how the plan handles toddler prep notes.",
    body: `<div class="card"><div id="setupHousehold" class="page"></div></div>` },
  2: { title: "Allergies and foods to avoid", lead: "The planner never picks a dinner that breaks these. You can change them later in Settings.",
    body: `<div class="card"><div id="setupAllergies" class="page"></div></div><div class="card"><h2>Foods to avoid</h2><div id="setupAvoid" class="page"></div></div>` },
  3: { title: "What's in your kitchen?", lead: "Tap the foods you have at home now. The planner uses them first. You can skip this and add foods later.",
    body: `<div id="setupPick" class="page"></div>` }
};
function drawSetup() {
  const st = SETUP[setupStep];
  $("setupStep").textContent = `Step ${setupStep} of 3`;
  $("h-setup").textContent = st.title;
  $("setupLead").textContent = st.lead;
  document.querySelectorAll("#scr-setup .steps i").forEach((x, i) => x.classList.toggle("on", i < setupStep));
  $("setupBody").innerHTML = st.body;
  $("setupBack").hidden = setupStep === 1;
  $("setupNext").textContent = setupStep === 3 ? "Finish" : "Next";
  if (setupStep === 3) drawPicker($("setupPick")); else drawEditors();
}
function setupGo(n) {
  setupStep = n; drawSetup(); window.scrollTo(0, 0);
  $("h-setup").tabIndex = -1; $("h-setup").focus({ preventScroll: true });
}
ACT["setup-back"] = () => setupGo(Math.max(1, setupStep - 1));
ACT["setup-next"] = () => {
  if (setupStep < 3) { setupGo(setupStep + 1); return; }
  const n = savePicks();
  S.settings.setupDone = true;
  save();
  go("pantry");
  toast(n ? `All set: ${plural(n, "food")} in your pantry` : "All set");
};

/* ========== Pantry (PAN-1 to PAN-6) ========== */
let pantryFilter = "all";
function itemRow(i, showSpot) {
  const f = foods.byId(i.foodId) || { name: "Unknown food" };
  const meta = [showSpot ? MP.spotLabel(MP.spotOf(i, foods)) : "", i.staple ? "Staple" : "", f.custom ? "Added by you" : ""].filter(Boolean).join(" · ");
  const label = MP.STATUS_LABEL[i.status];
  return `<div class="item"><button class="row" type="button" data-act="item-open" data-id="${esc(i.foodId)}"><b>${esc(f.name)}</b>${meta ? `<span>${meta}</span>` : ""}</button>
    <button class="pill ${i.status}" type="button" data-act="cycle" data-id="${esc(i.foodId)}" aria-label="${esc(f.name)}: ${label}. Tap to change.">${label}</button></div>`;
}
function drawPantry() {
  const low = MP.runningLow(S.pantry, foods);
  $("lowTab").textContent = low.length ? `Running low (${low.length})` : "Running low";
  document.querySelectorAll("[data-act=pfilter]").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === pantryFilter));
  const empty = !S.pantry.length;
  $("pantryEmpty").hidden = !empty;
  $("lowEmpty").hidden = empty || pantryFilter !== "low" || low.length > 0;
  $("pickMore").hidden = empty || pantryFilter !== "all";
  if (empty) { $("pantryList").innerHTML = ""; return; }
  if (pantryFilter === "low") {
    $("pantryList").innerHTML = low.length ? `<div class="rows">${low.map(i => itemRow(i, true)).join("")}</div>` : "";
    return;
  }
  $("pantryList").innerHTML = MP.groupBySpot(S.pantry, foods).map(g => `<div class="group"><h2>${MP.spotLabel(g.spot)} <small>${g.items.length}</small></h2>
    <div class="rows">${g.items.map(i => itemRow(i, false)).join("")}</div></div>`).join("");
}
ACT.pfilter = a => { pantryFilter = a.dataset.v; drawPantry(); };
ACT.cycle = a => keepFocus(a, () => { S.pantry = MP.cycleStatus(S.pantry, a.dataset.id); save(); drawPantry(); });

// Item sheet: status, storage spot, staple, rename (own foods), remove.
let itemId = null;
function drawItem() {
  const i = S.pantry.find(x => x.foodId === itemId);
  if (!i) { $("itemDlg").close(); return; }
  const f = foods.byId(i.foodId) || { name: "Unknown food" };
  const spot = MP.spotOf(i, foods);
  const why = f.id ? MP.blockedBy(f, S.settings) : null;
  $("itemTitle").textContent = f.name;
  $("itemBody").innerHTML = `
    <div class="field"><span class="lbl">Status</span><div class="seg status" role="group" aria-label="Status">${MP.STATUSES.map(s => `<button type="button" data-act="item-status" data-v="${s}" aria-pressed="${i.status === s}">${MP.STATUS_LABEL[s]}</button>`).join("")}</div></div>
    <div class="field"><span class="lbl">Kept in</span><div class="seg" role="group" aria-label="Kept in">${MP.SPOTS.map(s => `<button type="button" data-act="item-spot" data-v="${s.id}" aria-pressed="${spot === s.id}">${s.label}</button>`).join("")}</div></div>
    <label class="switch"><span><b>Staple</b><br><small class="muted">Goes on the shopping list when it's Low or Out, even if no dinner needs it.</small></span><input type="checkbox" data-change="item-staple" ${i.staple ? "checked" : ""}></label>
    ${f.custom ? `<div class="field"><label class="lbl" for="renameInput">Name</label><div class="toolbar"><input class="text" id="renameInput" value="${esc(f.name)}" maxlength="60" autocomplete="off"><button class="btn" type="button" data-act="item-rename">Save</button></div><span class="err" id="renameErr" role="alert"></span></div>` : ""}
    ${why ? `<p class="note warn">${esc(why)}. The planner won't use it in dinners.</p>` : ""}
    ${f.hazardNote ? `<p class="note info">For under-4s: ${esc(f.hazardNote)}.</p>` : ""}
    <button class="btn wide" type="button" data-act="item-remove">Remove from pantry</button>`;
}
ACT["item-open"] = a => { itemId = a.dataset.id; drawItem(); $("itemDlg").showModal(); };
ACT["item-close"] = () => $("itemDlg").close();
$("itemDlg").addEventListener("close", () => { const id = itemId; itemId = null; if (page === "pantry") { drawPantry(); const r = document.querySelector(`#pantryList [data-act=item-open][data-id="${CSS.escape(id || "")}"]`); if (r) r.focus(); } });
// Each change saves, redraws the sheet and the list behind it.
const itemChanged = () => { save(); drawItem(); if (page === "pantry") drawPantry(); };
ACT["item-status"] = a => keepFocus(a, () => { S.pantry = MP.setStatus(S.pantry, itemId, a.dataset.v); itemChanged(); });
ACT["item-spot"] = a => keepFocus(a, () => { S.pantry = MP.setSpot(S.pantry, itemId, a.dataset.v, foods); itemChanged(); });
INPUT["item-staple"] = i => { S.pantry = MP.setStaple(S.pantry, itemId, i.checked); save(); if (page === "pantry") drawPantry(); };
ACT["item-rename"] = () => {
  try {
    S.customFoods = MP.renameCustomFood(S.customFoods, itemId, $("renameInput").value, foods);
    foods.byId(itemId).name = S.customFoods.find(f => f.id === itemId).name;
    itemChanged(); toast("Name saved");
  } catch (e) { $("renameErr").textContent = e.message; }
};
ACT["item-remove"] = () => {
  const name = nameOf(itemId);
  S.pantry = MP.removeItem(S.pantry, itemId); save();
  $("itemDlg").close(); drawPantry(); toast(`Removed ${name}`);
};

// Add sheet: type a name, pick a suggestion (PAN-6), or add a new food of your own (REC-9).
let newFood = null;   // { name, spot, allergens } while the new-food form is open
function drawAdd() {
  $("addBody").innerHTML = `<label class="field"><span class="lbl">Food name</span>
      <input class="text" id="addInput" type="search" data-input="add" placeholder="Type a food, like rice" autocomplete="off" enterkeyhint="search"></label>
    <div class="sugg" id="addSugg"></div><div id="addNew" class="page" hidden></div>`;
}
function drawAddSugg() {
  const q = $("addInput").value;
  const hits = foods.search(q, { limit: 8 });
  const inPantry = new Set(S.pantry.map(i => i.foodId));
  hits.sort((x, y) => inPantry.has(y.id) - inPantry.has(x.id));
  const exact = hits.some(f => MP.normName(f.name) === MP.normName(q));
  $("addSugg").innerHTML = hits.map(f => {
    const why = MP.blockedBy(f, S.settings);
    const where = inPantry.has(f.id) ? `In your pantry · ${MP.STATUS_LABEL[S.pantry.find(i => i.foodId === f.id).status]}` : MP.spotLabel(f.spot);
    return `<button type="button" data-act="add-pick" data-id="${esc(f.id)}"><span><b>${esc(f.name)}</b><small>${where}</small></span>${why ? `<span class="chip warn">${esc(why)}</span>` : ""}</button>`;
  }).join("") + (q.trim() && !exact ? `<button type="button" class="new" data-act="add-new">Add “${esc(q.trim())}” as a new food</button>` : "");
}
function drawNewFood() {
  const box = $("addNew");
  const fam = S.settings.allergies;
  box.hidden = false; $("addSugg").innerHTML = "";
  box.innerHTML = `<div class="card">
    <h2>New food: ${esc(newFood.name)}</h2>
    <div class="field"><span class="lbl">Where do you keep it?</span><div class="seg" role="group" aria-label="Kept in">${MP.SPOTS.map(s => `<button type="button" data-act="new-spot" data-v="${s.id}" aria-pressed="${newFood.spot === s.id}">${s.label}</button>`).join("")}</div></div>
    ${fam.length ? `<div class="field"><span class="lbl">Does it contain any of these?</span><span class="hint">Asked once, so the planner can keep everyone safe. Check the label if you're not sure.</span>
      <div class="toggles">${fam.map(a => `<button class="tog" type="button" data-act="new-alg" data-v="${a}" aria-pressed="${newFood.allergens.includes(a)}">${MP.ALLERGENS.find(x => x.id === a).label}</button>`).join("")}</div></div>` : ""}
    <span class="err" id="newErr" role="alert"></span>
    <div class="btns"><button class="btn" type="button" data-act="new-cancel">Cancel</button><button class="btn primary" type="button" data-act="new-save">Add food</button></div></div>`;
}
function addDone(msg) {
  newFood = null; $("addNew").hidden = true; $("addNew").innerHTML = "";
  $("addInput").value = ""; $("addSugg").innerHTML = ""; $("addInput").focus();
  toast(msg);
}
ACT["add-open"] = () => { newFood = null; drawAdd(); $("addDlg").showModal(); $("addInput").focus(); };
ACT["add-close"] = () => { $("addDlg").close(); if (page === "pantry") drawPantry(); };
$("addDlg").addEventListener("close", () => { if (page === "pantry") drawPantry(); });
INPUT.add = () => { if (newFood) { newFood = null; $("addNew").hidden = true; } drawAddSugg(); };
$("addDlg").addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.target.id !== "addInput") return;
  e.preventDefault();
  const first = $("addSugg").querySelector("button"); if (first) first.click();
});
ACT["add-pick"] = a => {
  const id = a.dataset.id;
  if (S.pantry.some(i => i.foodId === id)) { addDone(`${nameOf(id)} is already in your pantry`); return; }
  S.pantry = MP.addItem(S.pantry, id, "have"); save();
  addDone(`Added ${nameOf(id)}`);
};
ACT["add-new"] = () => { newFood = { name: $("addInput").value.trim(), spot: "pantry", allergens: [] }; drawNewFood(); };
ACT["new-spot"] = a => { newFood.spot = a.dataset.v; keepFocus(a, drawNewFood); };
ACT["new-alg"] = a => {
  const v = a.dataset.v;
  newFood.allergens = newFood.allergens.includes(v) ? newFood.allergens.filter(x => x !== v) : [...newFood.allergens, v];
  keepFocus(a, drawNewFood);
};
ACT["new-cancel"] = () => { newFood = null; $("addNew").hidden = true; drawAddSugg(); $("addInput").focus(); };
ACT["new-save"] = () => {
  let food;
  try { food = MP.makeCustomFood(newFood.name, newFood, foods); }
  catch (e) { $("newErr").textContent = e.message; return; }
  S.customFoods = [...S.customFoods, food];
  foods.add(food);
  S.pantry = MP.addItem(S.pantry, food.id, "have");
  save();
  addDone(`Added ${food.name}`);
};

/* ========== Settings: backup and about ========== */
function drawSettings() {
  $("backupWhen").textContent = S.lastBackupAt ? `Last backup: ${fmtDay(S.lastBackupAt, { month: "short", day: "numeric", year: "numeric" })}` : "No backup yet";
  $("verText").textContent = APP_VERSION;
  $("foodsText").textContent = String(foods.all.length);
  persisted.then(p => { $("persistText").textContent = p ? "Kept safe" : "Not guaranteed"; });
}

$("exportBtn").addEventListener("click", () => {
  const now = Date.now();
  const text = MP.makeBackup(Object.assign({}, S, { lastBackupAt: now }), APP_VERSION, now);
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = MP.backupFileName(new Date(now));
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  S.lastBackupAt = now;
  save();
  drawSettings();
  toast("Backup saved to your downloads");
});

$("restoreBtn").addEventListener("click", () => { $("restoreFile").value = ""; $("restoreFile").click(); });
$("restoreFile").addEventListener("change", async () => {
  const file = $("restoreFile").files[0];
  if (!file) return;
  let next;
  try { next = MP.readBackup(await file.text()); }
  catch (e) { showNotice(e.message); return; }
  const when = next.lastBackupAt ? ` from ${fmtDay(next.lastBackupAt, { month: "short", day: "numeric", year: "numeric" })}` : "";
  const ok = await confirmBox("Restore this backup?", `Everything on this phone will be replaced with the backup${when}. This can't be undone.`, "Restore");
  if (!ok) return;
  const before = S;
  S = next;
  if (!save()) { S = before; return; }
  toast("Backup restored");
  // Custom foods come with the backup, so start fresh to pick them up everywhere.
  setTimeout(() => location.reload(), 900);
});

/* ========== App shell ========== */
$("today").textContent = fmtDay(Date.now());

if ("serviceWorker" in navigator) {
  const hadWorker = !!navigator.serviceWorker.controller;   // first visit: nothing to update from
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").then(reg => {
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (nw) nw.addEventListener("statechange", () => { if (nw.state === "activated" && hadWorker) $("updBanner").hidden = false; });
      });
    }).catch(() => {});
  });
}
$("updBtn").addEventListener("click", () => location.reload());

// Open on the page in the address (a reload keeps you on, say, Pantry). Settings opens over Plan.
{
  const first = pageFromHash();
  if (OVER.includes(first)) {
    history.replaceState({ page: "plan" }, "", location.pathname);
    history.pushState({ page: first, from: "plan" }, "", "#" + first);
  } else {
    history.replaceState({ page: first }, "", first === "plan" ? location.pathname : "#" + first);
  }
  showPage(first, false);
}
})();

// Started cleanly: tell the start-up guard in index.html, and allow an automatic repair again next time.
window.__mp.ok = true;
try { sessionStorage.removeItem("mp-autorepair"); } catch (e) {}
