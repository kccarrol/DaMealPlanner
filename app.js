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
const APP_VERSION = "11";
{
  const page = document.querySelector('meta[name="app-version"]');
  if (!page || page.content !== APP_VERSION) throw new Error(`index.html and app.js are from different versions (${page ? page.content : "older"} and ${APP_VERSION}).`);
  // Each helper file must have loaded; name the first one that didn't.
  const need = { "foodList.js": "FOOD_LIST", "foods.js": "createFoods", "store.js": "createStore", "pantry.js": "addItem", "starterRecipes.js": "STARTER_RECIPES", "recipes.js": "allRecipes", "planner.js": "planWeek", "shopping.js": "buildList", "share.js": "encodeShare", "week.js": "moveDinner" };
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
// OVER pages (Settings, Common foods, a recipe, the recipe editor) stack on top of a tab: Back (or
// the back gesture) returns one step. A page can carry one value in the address: #recipe/meatloaf.
// First-time setup (SET-6) shows until it's finished, with no tabs.
const TABS = ["plan", "shop", "pantry", "recipes"];
const OVER = ["settings", "pick", "recipe", "edit", "shared"];
const PAGES = [...TABS, ...OVER, "setup"];
const NO_TABS = ["setup", "pick", "edit"];
const TITLES = { plan: "This week", shop: "Shopping list", pantry: "Pantry", recipes: "Recipes", settings: "Settings", pick: "Common foods",
  recipe: "Recipe", edit: "Edit recipe", setup: "Welcome", shared: "Shared list" };
let page = "plan", param = "";
const parseHash = () => {
  const [h, ...rest] = decodeURIComponent(location.hash.slice(1)).split("/");
  // A list shared with this phone opens even before setup (SHOP-8).
  if (h === "shared" && S.shared) return { name: "shared", param: "" };
  if (!S.settings.setupDone) return { name: "setup", param: "" };
  if (h === "shared") return { name: "plan", param: "" };
  return PAGES.includes(h) && h !== "setup" ? { name: h, param: rest.join("/") } : { name: "plan", param: "" };
};
const hashOf = (name, p) => name === "plan" || name === "setup" ? location.pathname : "#" + name + (p ? "/" + encodeURIComponent(p) : "");
const depth = () => (history.state && history.state.depth) || 0;
const fromTab = () => (history.state && history.state.from) || "plan";

if ("scrollRestoration" in history) history.scrollRestoration = "manual";
function showPage(name, p = "", focus = true) {
  page = name; param = p;
  for (const x of PAGES) $("scr-" + x).hidden = x !== name;
  const under = OVER.includes(name) ? fromTab() : name;
  document.querySelectorAll("[data-tab]").forEach(t => {
    if (t.dataset.tab === under) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
  });
  const tabs = !NO_TABS.includes(name) && S.settings.setupDone;
  $("tabbar").hidden = !tabs; document.body.classList.toggle("no-tabs", !tabs);
  $("settingsBtn").hidden = !TABS.includes(name);
  document.title = name === "plan" ? "Meal Planner" : `${TITLES[name]} · Meal Planner`;
  window.scrollTo(0, (history.state && history.state.scroll) || 0);
  if (ENTER[name]) ENTER[name](p);
  const h1 = $("scr-" + name).querySelector("h1");
  if (focus && h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
}
function go(name, p = "") {
  if (OVER.includes(name)) {
    if (page === name && param === p) return;
    if (history.state) history.replaceState(Object.assign({}, history.state, { scroll: window.scrollY }), "");
    const from = TABS.includes(page) ? page : fromTab();
    history.pushState({ page: name, param: p, from, depth: depth() + 1 }, "", hashOf(name, p));
  } else {
    history.replaceState({ page: name, depth: 0 }, "", hashOf(name, p));
  }
  showPage(name, p);
}
function back() {
  if (depth() > 0) history.back();
  else go(TABS.includes(page) ? page : "plan");
}
// Leave every stacked page at once, then run `then` (used when a tab is tapped from a stacked page).
function unwind(then) {
  const d = depth();
  if (!d) { then(); return; }
  window.addEventListener("popstate", () => then(), { once: true });
  history.go(-d);
}
window.addEventListener("popstate", () => {
  const st = history.state;
  if (takeShareLink()) return;
  if (st && st.page && PAGES.includes(st.page) && (S.settings.setupDone || st.page === "shared")) showPage(st.page, st.param || "");
  else { const h = parseHash(); showPage(h.name, h.param); }
});
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]");
  if (g) { go(g.dataset.go, g.dataset.param || ""); return; }
  const t = e.target.closest("[data-tab]");
  if (t) { const name = t.dataset.tab; unwind(() => go(name)); return; }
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
  plan: drawPlan,
  shop: drawShop,
  shared: drawShared,
  recipes: drawRecipes,
  recipe: drawRecipe,
  edit: enterEdit,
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
  go("plan");
  toast(n ? `All set: ${plural(n, "food")} in your pantry` : "All set");
};

/* ========== Pantry (PAN-1 to PAN-6) ========== */
let pantryFilter = "all";
function itemRow(i, showSpot) {
  const f = foods.byId(i.foodId) || { name: "Unknown food" };
  const meta = [showSpot ? MP.spotLabel(MP.spotOf(i, foods)) : "", i.staple ? "Staple" : "", f.custom ? "Added by you" : ""].filter(Boolean).join(" · ");
  // Have / Low / Out side by side: every choice visible, one tap to set any of them (PAN-3).
  return `<div class="item"><button class="row" type="button" data-act="item-open" data-id="${esc(i.foodId)}"><b>${esc(f.name)}</b>${meta ? `<span>${meta}</span>` : ""}</button>
    <div class="seg status mini" role="group" aria-label="${esc(f.name)}">${MP.STATUSES.map(s =>
      `<button type="button" data-act="pstatus" data-id="${esc(i.foodId)}" data-v="${s}" aria-pressed="${i.status === s}">${MP.STATUS_LABEL[s]}</button>`).join("")}</div></div>`;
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
ACT.pstatus = a => keepFocus(a, () => { S.pantry = MP.setStatus(S.pantry, a.dataset.id, a.dataset.v); save(); drawPantry(); });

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
  const onList = new Set(addMode === "list" && S.list ? S.list.items.map(i => i.foodId) : []);
  if (addMode === "pantry") hits.sort((x, y) => inPantry.has(y.id) - inPantry.has(x.id));
  const exact = hits.some(f => MP.normName(f.name) === MP.normName(q));
  $("addSugg").innerHTML = hits.map(f => {
    const why = MP.blockedBy(f, S.settings);
    const where = onList.has(f.id) ? "On your list" : addMode === "list" ? MP.aisleLabel(f.aisle) + (inPantry.has(f.id) ? ` · Pantry: ${MP.STATUS_LABEL[S.pantry.find(i => i.foodId === f.id).status]}` : "")
      : inPantry.has(f.id) ? `In your pantry · ${MP.STATUS_LABEL[S.pantry.find(i => i.foodId === f.id).status]}` : MP.spotLabel(f.spot);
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
// The same sheet adds to the shopping list (SHOP-6) when opened from the Shop tab.
let addMode = "pantry";
function openAdd(mode) {
  addMode = mode; newFood = null; drawAdd();
  $("addTitle").textContent = mode === "list" ? "Add to list" : "Add food";
  $("addDlg").showModal(); $("addInput").focus();
}
ACT["add-open"] = () => openAdd("pantry");
ACT["add-close"] = () => $("addDlg").close();
$("addDlg").addEventListener("close", () => { if (page === "pantry") drawPantry(); if (page === "shop") drawShop(); });
INPUT.add = () => { if (newFood) { newFood = null; $("addNew").hidden = true; } drawAddSugg(); };
$("addDlg").addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.target.id !== "addInput") return;
  e.preventDefault();
  const first = $("addSugg").querySelector("button"); if (first) first.click();
});
ACT["add-pick"] = a => {
  const id = a.dataset.id;
  if (addMode === "list") { addToList(id); return; }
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
  if (addMode === "list") { addToList(food.id); return; }
  S.pantry = MP.addItem(S.pantry, food.id, "have");
  save();
  addDone(`Added ${food.name}`);
};

/* ========== Plan (PLAN-1 to PLAN-13) ========== */
// S.plan is the week: { start, seed, nights, notes, confirmed, built }. built is false while the
// family is still choosing nights and dinners; "Fill the rest" fills it.
const pad2 = n => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const planCtx = () => ({ recipes: recipeList(), foods, pantry: S.pantry, settings: S.settings, ratings: S.ratings });
const shortDate = d => new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
const currentPlan = () => (S.plan && MP.addDays(S.plan.start, 6) >= todayStr() ? S.plan : null);
const newSeed = () => 1 + Math.floor(Math.random() * 1e9);
let pickFor = null;   // night index the dinner picker is choosing for

function drawPlan() {
  const w = currentPlan();
  const start = w ? w.start : MP.upcomingStart(todayStr(), S.settings.shopDay);
  $("planSub").textContent = `${MP.dayName(start)} ${shortDate(start)} to ${MP.dayName(MP.addDays(start, 6))} ${shortDate(MP.addDays(start, 6))}`;
  if (!w) drawPlanStart(start);
  else if (!w.built) drawBuilder(w);
  else drawPlanned(w);
  // Before the week is planned, the backup reminder goes under the first card.
  if (!w || !w.built) {
    const first = $("planBody").firstElementChild;
    if (first) first.insertAdjacentHTML("afterend", backupNudge()); else $("planBody").innerHTML = backupNudge();
  }
}
function drawPlanStart(start) {
  const count = recipeList().length;
  $("planBody").innerHTML = `<div class="hero">
      <h2>Plan your dinners</h2>
      <p>One tap fills the week with dinners that share ingredients and use what you have at home, so the shop is smaller.</p>
      <div class="btns"><button class="btn primary" type="button" data-act="plan-go">Plan my week</button>
      <button class="btn" type="button" data-act="plan-build">Choose dinners first</button></div>
    </div>
    <p class="hint muted">The week starts on your shopping day, ${MP.DAYS[S.settings.shopDay]}. Change it in Settings. ${plural(count, "recipe")} to choose from.</p>`;
}
ACT["plan-go"] = () => {
  const start = MP.upcomingStart(todayStr(), S.settings.shopDay);
  S.plan = Object.assign(MP.planWeek(planCtx(), { start, seed: newSeed() }), { built: true });
  save(); drawPlan();
};
ACT["plan-build"] = () => {
  S.plan = Object.assign(MP.emptyWeek(MP.upcomingStart(todayStr(), S.settings.shopDay)), { built: false });
  save(); drawPlan();
};

// Choosing nights and dinners before the fill (the doc's steps 1 and 2).
function drawBuilder(w) {
  const picks = w.nights.filter(n => n.recipeId).length, cooking = w.nights.filter(n => !n.skip).length;
  $("planBody").innerHTML = `<p class="muted">Turn off nights you're eating out or away, and pick any dinners you want. The app fills the rest.</p>` +
    w.nights.map((n, i) => {
      const r = n.recipeId && recipeById(n.recipeId);
      return `<div class="night ${n.skip ? "skip" : ""}"><div class="when"><b>${MP.dayName(n.date)} · ${shortDate(n.date)}</b>
        <label class="switch"><span class="muted">${n.skip ? "Not cooking" : "Cooking"}</span><input type="checkbox" data-change="b-cook" data-i="${i}" ${n.skip ? "" : "checked"} aria-label="Cooking on ${MP.dayName(n.date)}"></label></div>
        ${n.skip ? "" : r ? `<div class="acts"><b class="dish" style="min-height:0">${esc(r.name)}</b></div><div class="acts"><button class="btn" type="button" data-act="pick-dinner" data-i="${i}">Change</button><button class="btn" type="button" data-act="b-unpick" data-i="${i}">Let the app choose</button></div>`
          : `<div class="acts"><button class="btn" type="button" data-act="pick-dinner" data-i="${i}">Pick a dinner</button><span class="hint muted" style="align-self:center">or the app chooses</span></div>`}
      </div>`;
    }).join("") +
    `<div class="foot"><button class="btn" type="button" data-act="plan-cancel">Cancel</button><button class="btn primary" type="button" data-act="plan-fill" ${cooking ? "" : "disabled"}>${picks >= cooking && cooking ? "Done" : "Fill the rest"}</button></div>`;
}
INPUT["b-cook"] = i => { S.plan = MP.setSkip(S.plan, +i.dataset.i, !i.checked); save(); keepFocus(i, drawPlan); };
ACT["b-unpick"] = a => { S.plan = MP.setPick(planCtx(), S.plan, +a.dataset.i, null); save(); drawPlan(); };
ACT["plan-cancel"] = () => { S.plan = null; save(); drawPlan(); };
ACT["plan-fill"] = () => {
  S.plan = Object.assign(MP.reshuffle(planCtx(), S.plan, newSeed()), { built: true });
  save(); drawPlan(); window.scrollTo(0, 0);
};

// The planned week shows two ways (switch at the top): Week, every night in one compact list, and
// Day, a strip of the 7 days to pick one and see its meals in full with their buttons.
// The choice lasts until the app closes. Without one, the app opens on today during the week.
// In the Week view, tapping a meal opens that day's details in place (planOpen); tap again to close.
let planView = null, planDay = null, planDayFor = null, planOpen = null;
const ICON_DINNER = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1.5-3 4-3 7v3h3"/></svg>`;
const ICON_LUNCH = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
const ICON_NEXT = `<svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;
const shortDay = d => MP.dayName(d).slice(0, 3);
const dayNum = d => +d.slice(8, 10);
const longDate = d => new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

function drawPlanned(w) {
  const d = MP.describeWeek(planCtx(), w);
  const t = todayStr(), ti = MP.todayIndex(w, t);
  if (planDayFor !== w.start) { planDayFor = w.start; planDay = null; planOpen = null; }
  const view = planView || (ti >= 0 ? "day" : "week");
  const day = planDay != null ? planDay : ti >= 0 ? ti : 0;
  const sw = `<div class="seg viewsw" role="group" aria-label="Show the plan by">${[["week", "Week"], ["day", "Day"]].map(([v, l]) =>
    `<button type="button" data-act="plan-view" data-v="${v}" aria-pressed="${view === v}">${l}</button>`).join("")}</div>`;
  const notes = (w.notes || []).map(x => `<p class="note warn">${esc(x)}</p>`).join("");
  const extras = thawNote(w, t) + checkInCard(w, t) + notes + backupNudge();
  const foot = `<div class="btns"><button class="btn" type="button" data-act="w-shuffle">Shuffle the rest</button><button class="btn" type="button" data-act="w-restart">Start over</button></div>` +
    (w.confirmed ? `<div class="note info">Week confirmed. Your shopping list is ready.</div><button class="btn wide" type="button" data-go="shop">Open shopping list</button>`
      : `<div class="foot"><button class="btn primary wide" type="button" data-act="w-confirm">Confirm week</button></div>`);
  $("planBody").innerHTML = sw + (view === "day" ? dayView(d, day, ti, t) + extras : weekView(w, d, ti, t, extras)) + foot;
}

// Week view: one row per day, the date on the left and its meals on the right. A meal opens the
// day's details underneath, with the same buttons as the Day view.
function weekView(w, d, ti, t, extras) {
  const sum = `<div class="wk-sum"><p><b>${plural(d.dinners, "dinner")}</b> planned · <b>${d.toBuy === 1 ? "1 food" : d.toBuy + " foods"}</b> to buy</p>
    ${w.confirmed ? "" : `<p class="muted">Tap a dinner to see more, swap or move it, then confirm the week.</p>`}</div>`;
  const rows = d.nights.map((n, i) => {
    const past = n.date < t;
    const tag = i === ti ? `<small>Today</small>` : "", open = planOpen === i;
    const meal = (kind, icon, name, meta, cls = "") => `<button class="wmeal ${cls}" type="button" data-act="plan-open" data-i="${i}" aria-expanded="${open}">
        <span class="ic">${icon}</span><span class="txt"><small>${kind}</small><b>${name}</b>${meta ? `<span class="meta">${meta}</span>` : ""}</span>${ICON_NEXT}</button>`;
    const dinner = n.skip ? meal("Dinner", ICON_DINNER, "Not cooking", "", "off")
      : !n.recipe ? meal("Dinner", ICON_DINNER, "No dinner yet", past ? "" : "Tap to pick one", "todo")
      : meal("Dinner", ICON_DINNER, esc(n.recipe.name), esc([`${n.recipe.minutes} min`, n.sideName ? `Side: ${lower(n.sideName)}` : "",
          n.cookDouble ? "Cook double" : n.makesLeftovers ? "Makes leftovers" : "", n.picked && !past ? "You picked" : ""].filter(Boolean).join(" · ")));
    const lunch = n.lunch ? meal("Lunch", ICON_LUNCH, `Leftover ${esc(lower(n.lunch))}`, "") : "";
    return `<div class="wday ${i === ti ? "today" : ""} ${past ? "past" : ""} ${open ? "open" : ""}">
      <div class="wdate"><span>${shortDay(n.date)}</span><b>${dayNum(n.date)}</b>${tag}</div>
      <div class="wmeals">${lunch}${dinner}</div>${open ? `<div class="wmore">${dinnerMore(n, i, past)}</div>` : ""}</div>`;
  }).join("");
  return sum + extras + `<div class="wk">${rows}</div>`;
}
ACT["plan-view"] = a => { planView = a.dataset.v; drawPlan(); };
ACT["plan-open"] = a => { const i = +a.dataset.i; planOpen = planOpen === i ? null : i; keepFocus(a, drawPlan); };

// Day view: the 7-day strip, then the chosen day's meals. A dot marks a day with a dinner planned.
function dayView(d, i, ti, t) {
  const strip = `<div class="daystrip" role="group" aria-label="Choose a day">${d.nights.map((n, j) =>
    `<button type="button" data-act="plan-pick-day" data-i="${j}" aria-pressed="${j === i}" class="${j === ti ? "today" : ""}" aria-label="${MP.dayName(n.date)} ${dayNum(n.date)}${j === ti ? ", today" : ""}">
      <span>${shortDay(n.date)}</span><b>${dayNum(n.date)}</b><i class="${n.recipe && !n.skip ? "on" : ""}"></i></button>`).join("")}</div>`;
  const n = d.nights[i];
  const head = `<div class="dayhead"><h2>${longDate(n.date)}</h2>${i === ti ? `<span class="chip ok">Today</span>` : n.date < t ? `<span class="chip fact">Past</span>` : n.picked && !n.skip ? `<span class="chip ok">You picked</span>` : ""}</div>`;
  const lunch = n.lunch ? `<div class="card meal lunch"><span class="chip fact">Lunch</span><b>Leftover ${esc(lower(n.lunch))}</b></div>` : "";
  return strip + head + lunch + dinnerCard(n, i, i === ti, n.date < t);
}
ACT["plan-pick-day"] = a => { planDay = +a.dataset.i; drawPlan(); };

// One night's dinner in full. Tonight's is the big blue card, with its recipe and toddler notes (PLAN-14).
function dinnerCard(n, i, tonight, past) {
  const cls = tonight ? "hero" : "card meal";
  const label = tonight ? `<span class="label">Tonight's dinner</span>` : `<span class="chip info">Dinner</span>`;
  if (n.skip) return `<div class="${cls} ${tonight ? "" : "skip"}">${label}<h2>Not cooking${tonight ? " tonight" : ""}</h2>${dinnerButtons(n, i, past)}</div>`;
  if (!n.recipe) return `<div class="${cls}">${label}<h2>No dinner planned</h2>${dinnerNotes(n, past)}${dinnerButtons(n, i, past)}</div>`;
  const r = n.recipe;
  const meta = [`${r.minutes} min`, n.cookDouble ? "Cook double" : n.makesLeftovers ? "Makes leftovers" : "", n.sideName ? `Side: ${lower(n.sideName)}` : ""].filter(Boolean).join(" · ");
  return `<div class="${cls}">${label}
    <button class="dish" type="button" data-go="recipe" data-param="${esc(r.id)}">${esc(r.name)}</button>
    <span class="meta">${esc(meta)}</span>${dinnerNotes(n, past, !tonight)}${dinnerButtons(n, i, past, tonight)}</div>`;
}
// What the Week view shows when a day is opened: the same notes and buttons, without the name.
const dinnerMore = (n, i, past) => dinnerNotes(n, past, true) + dinnerButtons(n, i, past) ||
  `<p class="why">${n.skip ? "Not cooking" : "No dinner"} that night.</p>`;
// Why it was chosen, any warning, and the toddler's notes (PLAN-9, PLAN-14).
function dinnerNotes(n, past, why) {
  if (past) return "";
  if (!n.recipe) return n.skip ? "" : n.warn ? `<p class="note warn">${esc(n.warn)}</p>` : `<p class="why">No dinner fits your rules for this night.</p>`;
  const r = n.recipe, sf = MP.safety(r, foods, S.settings);
  const tod = MP.hasToddler(S.settings) && (r.toddler || sf.hazards.length || n.sideNote) ? `<div class="tod"><b>For the toddler</b>
      ${r.toddler ? `<span>${esc(r.toddler)}</span>` : ""}${sf.hazards.map(h => `<span>${esc(nameOf(h.foodId))}: ${esc(h.note)}</span>`).join("")}
      ${n.sideNote ? `<span>${esc(n.sideName)} (side): ${esc(n.sideNote)}</span>` : ""}</div>` : "";
  return (why && n.reason ? `<p class="why">${esc(n.reason)}</p>` : "") + (n.warn ? `<p class="note warn">${esc(n.warn)}</p>` : "") + tod;
}
// Past nights can't be changed, so they get no buttons (PLAN-14).
function dinnerButtons(n, i, past, main) {
  if (past) return "";
  if (n.skip) return `<div class="btns"><button class="btn" type="button" data-act="w-unskip" data-i="${i}">Plan a dinner</button></div>`;
  if (!n.recipe) return `<div class="btns"><button class="btn primary" type="button" data-act="pick-dinner" data-i="${i}">Pick a dinner</button><button class="btn" type="button" data-act="w-skip" data-i="${i}">Not cooking</button></div>`;
  return `<button class="btn ${main ? "primary " : ""}wide" type="button" data-go="recipe" data-param="${esc(n.recipe.id)}">Open recipe</button>
    <div class="btns trio"><button class="btn" type="button" data-act="swap" data-i="${i}">Swap</button><button class="btn" type="button" data-act="move" data-i="${i}">Move</button><button class="btn" type="button" data-act="w-skip" data-i="${i}">Not cooking</button></div>`;
}

/* ---------- Through the week (PLAN-14, PLAN-15, PAN-8) ---------- */
// PLAN-15: the evening before a dinner whose meat or fish is in the freezer.
function thawNote(w, t) {
  return MP.thawTonight(planCtx(), w, t).map(x => `<div class="note warn"><b>Thaw tonight:</b> ${esc(x.foods.map(nameOf).map(lower).join(" and "))} for tomorrow's ${esc(lower(recipeById(x.recipeId).name))}. Move it from the freezer to the fridge.</div>`).join("");
}
// PAN-8: the day after a dinner, check what's left of its ingredients. Dismissing changes nothing.
function checkInCard(w, t) {
  const ci = MP.checkIn(planCtx(), w, t);
  if (!ci) return "";
  return `<div class="card"><h2>${esc(recipeById(ci.recipeId).name)} last night</h2>
    <p class="muted">Is there still some left? Update your pantry so the next list is right.</p>
    ${ci.foods.map(id => { const p = S.pantry.find(x => x.foodId === id);
      return `<div class="ci-row"><b>${esc(nameOf(id))}</b><div class="seg status" role="group" aria-label="${esc(nameOf(id))}">${MP.STATUSES.map(v =>
        `<button type="button" data-act="ci-status" data-id="${esc(id)}" data-v="${v}" aria-pressed="${p && p.status === v}">${MP.STATUS_LABEL[v]}</button>`).join("")}</div></div>`; }).join("")}
    <button class="btn wide" type="button" data-act="ci-done" data-date="${ci.date}">Done</button></div>`;
}
ACT["ci-status"] = a => keepFocus(a, () => { S.pantry = MP.setStatus(S.pantry, a.dataset.id, a.dataset.v); save(); drawPlan(); });
ACT["ci-done"] = a => { S.plan = MP.seeCheckIn(S.plan, a.dataset.date); save(); drawPlan(); };

// Move a dinner to another night: the two nights change places (PLAN-14).
function openMove(i) {
  pickFor = i;
  const t = todayStr(), n = S.plan.nights[i];
  const name = id => recipeById(id) ? recipeById(id).name : "a dinner";
  $("swapTitle").textContent = `Move ${MP.dayName(n.date)}'s dinner`;
  const opts = S.plan.nights.map((m, j) => j === i || m.date < t ? "" :
    `<button class="opt" type="button" data-act="move-to" data-i="${j}"><b>${MP.dayName(m.date)} · ${shortDate(m.date)}</b><small>${m.skip ? "Not cooking that night" : m.recipeId ? `Swaps with ${esc(name(m.recipeId))}` : "No dinner planned"}</small></button>`).join("");
  $("swapBody").innerHTML = opts ? `<div class="opts">${opts}</div>` : `<p class="muted">There are no other nights left this week.</p>`;
  if (!$("swapDlg").open) $("swapDlg").showModal();
}
ACT.move = a => openMove(+a.dataset.i);
ACT["move-to"] = a => {
  const from = pickFor, to = +a.dataset.i, r = recipeById(S.plan.nights[from].recipeId);
  S.plan = MP.moveDinner(S.plan, from, to);
  $("swapDlg").close(); planChanged();
  toast(`${r ? r.name : "Dinner"} moved to ${MP.dayName(S.plan.nights[to].date)}`);
};

// APP-4: a reminder on the Plan tab after 14 days without a backup.
function backupNudge() {
  const days = MP.backupDue(S);
  if (!days) return "";
  return `<div class="note warn nudge"><span>${S.lastBackupAt ? `It's been ${days} days since your last backup.` : "You haven't made a backup yet."} Your plans, pantry and recipes are only on this phone.</span>
    <div class="btns"><button class="btn" type="button" data-act="backup-later">Not now</button><button class="btn primary" type="button" data-act="backup-now">Export backup</button></div></div>`;
}
ACT["backup-now"] = () => { $("exportBtn").click(); drawPlan(); };
ACT["backup-later"] = () => { S.backupSnoozeUntil = Date.now() + MP.SNOOZE_DAYS * 864e5; save(); drawPlan(); };
const planChanged = () => { save(); drawPlan(); };
ACT["w-skip"] = a => {
  S.plan = MP.setSkip(S.plan, +a.dataset.i, true); planChanged();
  // Food already bought stays in the pantry as Have (PLAN-14).
  if (listLive() && S.plan.start === S.list.week) toast("Not cooking. Anything you bought for it stays in your pantry.");
};
ACT["w-unskip"] = a => { S.plan = MP.setSkip(S.plan, +a.dataset.i, false); openSwap(+a.dataset.i); planChanged(); };
ACT["w-shuffle"] = () => {
  const kept = S.plan.nights.filter(n => n.picked).length;
  S.plan = MP.reshuffle(planCtx(), MP.lockPast(S.plan, todayStr()), newSeed()); planChanged();
  toast(kept ? `Shuffled. Your ${plural(kept, "pick")} stayed.` : "Shuffled");
};
ACT["w-restart"] = async () => {
  if (!(await confirmBox("Start over?", "This week's plan will be cleared. Your recipes, pantry and shopping list stay as they are.", "Start over"))) return;
  S.plan = null; planChanged();
};
ACT["w-confirm"] = () => { S.plan.confirmed = true; makeList(); planChanged(); toast("Week confirmed. Your shopping list is ready."); };

// Swap sheet: 3 to 5 dinners ranked by overlap, or any dinner (PLAN-6).
function openSwap(i) {
  pickFor = i;
  const n = S.plan.nights[i];
  const alts = MP.alternatives(planCtx(), S.plan, i, 5);
  const delta = x => x === 0 ? "No extra foods to buy" : x > 0 ? `${plural(x, "more food")} to buy` : `${plural(-x, "food")} fewer to buy`;
  $("swapTitle").textContent = `Swap ${MP.dayName(n.date)}'s dinner`;
  $("swapBody").innerHTML = (alts.length ? `<div class="opts">${alts.map(a => {
      const r = recipeById(a.recipeId);
      return `<button class="opt" type="button" data-act="swap-to" data-id="${esc(a.recipeId)}"><b>${esc(r.name)}</b><small>${esc(a.reason)}</small><small>${delta(a.delta)} · ${r.minutes} min</small></button>`;
    }).join("")}</div>` : `<p class="muted">No other dinner fits this night's rules. You can still pick any dinner.</p>`) +
    `<button class="btn wide" type="button" data-act="pick-any">Pick any dinner</button>`;
  if (!$("swapDlg").open) $("swapDlg").showModal();
}
ACT.swap = a => openSwap(+a.dataset.i);
ACT["swap-to"] = a => {
  S.plan = MP.swap(planCtx(), S.plan, pickFor, a.dataset.id);
  $("swapDlg").close(); planChanged(); toast(`${MP.dayName(S.plan.nights[pickFor].date)}: ${recipeById(a.dataset.id).name}`);
};
ACT["sheet-close"] = () => $("swapDlg").close();
// Any dinner, with a search; one that breaks a rule can still be picked, with the reason shown (PLAN-1).
function drawPickAny(q = "") {
  const used = new Set(S.plan.nights.map(n => n.recipeId).filter(Boolean));
  const qq = MP.normName(q);
  const list = recipeList().filter(r => !qq || MP.normName(r.name).includes(qq) || r.ingredients.some(i => MP.normName(nameOf(i.foodId)).includes(qq)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const box = $("pickAnyList");
  box.innerHTML = list.map(r => {
    const sf = MP.safety(r, foods, S.settings);
    const note = sf.blocked ? `<small class="err">${esc(sf.blocked)}</small>` : sf.noSafePrep ? `<small class="err">Not safe for your youngest</small>` : "";
    return `<button class="opt" type="button" data-act="swap-to" data-id="${esc(r.id)}"><b>${esc(r.name)}</b><small>${recipeMeta(r)}${used.has(r.id) ? " · Already this week" : ""}</small>${note}</button>`;
  }).join("") || `<p class="muted">No dinners match.</p>`;
}
function openPickAny(i) {
  pickFor = i;
  $("swapTitle").textContent = `Pick ${MP.dayName(S.plan.nights[i].date)}'s dinner`;
  $("swapBody").innerHTML = `<input class="text" type="search" data-input="pick-any" placeholder="Search dinners or ingredients" aria-label="Search dinners" autocomplete="off"><div class="opts" id="pickAnyList"></div>`;
  drawPickAny();
  if (!$("swapDlg").open) $("swapDlg").showModal();
}
ACT["pick-any"] = () => openPickAny(pickFor);
ACT["pick-dinner"] = a => openPickAny(+a.dataset.i);
INPUT["pick-any"] = i => drawPickAny(i.value);

/* ========== Shopping list (SHOP-1 to SHOP-9, PAN-7) ========== */
// S.list is built when the week is confirmed (shape at the top of shopping.js). Checking an item
// off sets the pantry to Have; the list stays until a new week is confirmed.
const listLive = () => (S.list && MP.addDays(S.list.week, 6) >= todayStr() ? S.list : null);
const listTitle = l => `Shopping list for ${MP.shortDay(l.week)} ${shortDate(l.week)}`;
function makeList() {
  const prev = S.list && S.list.week === S.plan.start ? S.list
    // A new week: carry over only things added by hand and not bought yet.
    : S.list ? { items: S.list.items.filter(i => i.extra && !i.checked) } : null;
  S.list = MP.buildList(planCtx(), S.plan, prev);
}
const planForList = l => { const w = currentPlan(); return w && w.built && w.start === l.week ? w : null; };

function lineRow(i) {
  const f = foods.byId(i.foodId) || { name: "Unknown food" };
  const detail = [i.uses.length ? esc(MP.usesText(i.uses)) : "", i.staple ? `<span class="tag">Staple</span>` : "", i.extra ? "Added by you" : ""].filter(Boolean).join(" · ");
  return `<div class="line"><button class="check" type="button" data-act="check" data-id="${esc(i.foodId)}" aria-pressed="${i.checked}">
      <span class="box" aria-hidden="true">✓</span><span class="t"><b>${esc(f.name)}</b>${detail ? `<small>${detail}</small>` : ""}</span></button>
    <button class="more" type="button" data-act="line-open" data-id="${esc(i.foodId)}" aria-label="More about ${esc(f.name)}"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button></div>`;
}
function drawShop() {
  const l = listLive();
  const shared = S.shared ? `<button class="btn wide" type="button" data-go="shared">Open the list shared with you</button>` : "";
  if (!l) {
    $("shopSub").textContent = "";
    $("shopBody").innerHTML = `<div class="card empty">
      <div class="art"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 8H6.2"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/></svg></div>
      <h2>Nothing to buy yet</h2>
      <p class="muted">Confirm your week on the Plan tab. Everything you need that isn't at home shows here, sorted by aisle.</p>
      <button class="btn primary" type="button" data-go="plan">Go to Plan</button></div>` + shared;
    return;
  }
  $("shopSub").textContent = `${MP.dayName(l.week)} ${shortDate(l.week)} to ${MP.dayName(MP.addDays(l.week, 6))} ${shortDate(MP.addDays(l.week, 6))}`;
  const left = l.items.filter(i => !i.checked).length, got = l.items.length - left;
  const w = planForList(l);
  const stale = w ? MP.isStale(l, w) : !currentPlan() || currentPlan().start !== l.week;
  const staleNote = !stale ? "" : w ? `<div class="note warn">Your plan changed since this list was made. Refresh to match it.</div>`
    : `<div class="note warn">The plan this list came from was cleared. Plan and confirm a week to make a new list.</div>`;
  const home = l.home.length ? `<div class="group"><h2>Check at home <small>${l.home.length}</small></h2>
      <p class="hint muted">You have these, and the plan uses a lot of them or they go off fast. Have a look before you leave.</p>
      <div class="rows">${l.home.map(h => { const f = foods.byId(h.foodId) || { name: "Unknown food" };
        const n = new Set(h.uses.map(u => u.date)).size;
        const why = [n >= 2 ? `In ${n} dinners` : "", h.perishable ? "Goes off fast" : ""].filter(Boolean).join(" · ");
        return `<div class="item"><div class="row"><b>${esc(f.name)}</b><span>${why} · ${esc(MP.usesText(h.uses))}</span></div>
          <button class="pill have" type="button" data-act="need" data-id="${esc(h.foodId)}" aria-label="Need ${esc(f.name)}: add it to the list">Need it</button></div>`; }).join("")}</div></div>` : "";
  const groups = MP.groupList(l, foods).map(g => `<div class="group"><h2>${esc(g.label)} <small>${g.items.filter(i => !i.checked).length} of ${g.items.length}</small></h2>
    <div class="rows">${g.items.map(lineRow).join("")}</div></div>`).join("");
  $("shopBody").innerHTML = `<div class="hero"><div class="big">
      <span><b>${left}</b>to buy</span><span><b>${got}</b>checked off</span></div>
      <p>${l.done ? "Shopping done. Your pantry is up to date." : left ? "Tap an item as it goes in the cart. Your pantry updates as you go." : "Everything is checked off."}</p></div>
    ${staleNote}
    <div class="btns"><button class="btn" type="button" data-act="list-add">Add item</button><button class="btn" type="button" data-act="list-share">Share</button>
      ${w ? `<button class="btn" type="button" data-act="list-refresh">Refresh</button>` : ""}</div>
    ${home}${groups || `<p class="muted">Nothing on the list. Add anything else you need.</p>`}
    ${l.done ? "" : `<div class="foot"><button class="btn primary wide" type="button" data-act="list-done">Done shopping</button></div>`}${shared}`;
}
// The screen stays still while the checked item drops to the bottom of its aisle (SHOP-5).
ACT.check = a => {
  const id = a.dataset.id, on = a.getAttribute("aria-pressed") !== "true", y = window.scrollY;
  ({ list: S.list, pantry: S.pantry } = MP.checkOff(S.list, S.pantry, id, on));
  save(); drawShop();
  const again = document.querySelector(`#shopBody .check[data-id="${CSS.escape(id)}"]`);
  if (again) again.focus({ preventScroll: true });
  window.scrollTo(0, y);
};
ACT.need = a => { S.list = MP.needIt(S.list, a.dataset.id); save(); drawShop(); toast(`${nameOf(a.dataset.id)} is on the list`); };
ACT["list-add"] = () => openAdd("list");
function addToList(id) {
  if (S.list.items.some(i => i.foodId === id)) { addDone(`${nameOf(id)} is already on the list`); return; }
  S.list = MP.addExtra(S.list, id); save();
  addDone(`Added ${nameOf(id)} to the list`);
}
ACT["list-refresh"] = () => {
  const w = planForList(S.list);
  if (!w) return;
  S.list = MP.buildList(planCtx(), w, S.list); save(); drawShop(); toast("List refreshed. Checked and added items stayed.");
};

// The sheet for one line: which dinners need it, staple (SHOP-6), aisle for foods you added (SHOP-4).
let lineId = null;
function drawLine() {
  const i = S.list && S.list.items.find(x => x.foodId === lineId);
  if (!i) { $("lineDlg").close(); return; }
  const f = foods.byId(i.foodId) || { name: "Unknown food" };
  const p = S.pantry.find(x => x.foodId === i.foodId);
  $("lineTitle").textContent = f.name;
  const uses = i.uses.map(u => { const r = recipeById(u.recipeId);
    return `<li>${MP.dayName(u.date)}: ${esc(r ? r.name : "a dinner")}${u.side ? " (side)" : u.amount ? ` · ${esc(u.amount)}${u.double ? " ×2" : ""}` : ""}</li>`; }).join("");
  $("lineBody").innerHTML = `${uses ? `<div class="field"><span class="lbl">For</span><ul class="plain">${uses}</ul></div>` : `<p class="muted">${i.staple ? "A staple you're low on or out of." : "Added by hand."}</p>`}
    <label class="switch"><span><b>Staple</b><br><small class="muted">Goes on the list whenever it's Low or Out in your pantry.</small></span><input type="checkbox" data-change="line-staple" ${p && p.staple ? "checked" : ""}></label>
    ${f.custom ? `<label class="field"><span class="lbl">Aisle</span><select class="text" data-change="line-aisle">${MP.AISLES.map(a => `<option value="${a.id}" ${f.aisle === a.id ? "selected" : ""}>${a.label}</option>`).join("")}</select>
      <span class="hint">Foods you add start in Other. Move it once and it stays there.</span></label>` : ""}
    ${i.extra && !i.uses.length ? `<button class="btn wide" type="button" data-act="line-remove">Remove from list</button>` : ""}`;
}
ACT["line-open"] = a => { lineId = a.dataset.id; drawLine(); $("lineDlg").showModal(); };
ACT["line-close"] = () => $("lineDlg").close();
$("lineDlg").addEventListener("close", () => { lineId = null; if (page === "shop") drawShop(); });
INPUT["line-staple"] = i => {
  if (!S.pantry.some(x => x.foodId === lineId)) S.pantry = MP.addItem(S.pantry, lineId, "out");
  S.pantry = MP.setStaple(S.pantry, lineId, i.checked);
  S.list = Object.assign({}, S.list, { items: S.list.items.map(x => x.foodId === lineId ? Object.assign({}, x, { staple: i.checked || undefined }) : x) });
  save(); drawShop();
};
INPUT["line-aisle"] = i => {
  S.customFoods = S.customFoods.map(f => f.id === lineId ? Object.assign({}, f, { aisle: i.value }) : f);
  foods.byId(lineId).aisle = i.value;
  save(); drawShop(); toast(`Moved to ${MP.aisleLabel(i.value)}`);
};
ACT["line-remove"] = () => { const n = nameOf(lineId); S.list = MP.removeExtra(S.list, lineId); save(); $("lineDlg").close(); toast(`Removed ${n}`); };

// Done shopping (SHOP-7): what's left, and the dinners that needed it, with a swap for each.
ACT["list-done"] = () => {
  const left = MP.leftOver(S.list, recipeList());
  if (!left.items.length) { S.list = Object.assign({}, S.list, { done: Date.now() }); save(); drawShop(); toast("Shopping done"); return; }
  const w = planForList(S.list);
  lineId = null;
  $("lineTitle").textContent = "Not bought yet";
  $("lineBody").innerHTML = `<p>${left.items.map(i => esc(nameOf(i.foodId))).join(", ")}</p>
    ${w && left.nights.length ? `<p class="muted">These dinners needed them. Swap one for a dinner that uses what you have, or keep it and buy them later.</p>
    <div class="opts">${left.nights.map(n => { const r = recipeById(n.recipeId);
      return `<button class="opt" type="button" data-act="done-swap" data-date="${n.date}"><b>Swap ${MP.dayName(n.date)}'s dinner</b><small>${esc(r.name)} · needs ${esc(n.foods.map(nameOf).map(lower).join(", "))}</small></button>`; }).join("")}</div>` : ""}
    <div class="btns"><button class="btn" type="button" data-act="line-close">Keep shopping</button><button class="btn primary" type="button" data-act="done-anyway">Finish anyway</button></div>`;
  $("lineDlg").showModal();
};
ACT["done-anyway"] = () => { S.list = Object.assign({}, S.list, { done: Date.now() }); save(); $("lineDlg").close(); toast("Shopping done"); };
ACT["done-swap"] = a => {
  S.list = Object.assign({}, S.list, { done: Date.now() }); save();
  $("lineDlg").close();
  const i = S.plan.nights.findIndex(n => n.date === a.dataset.date);
  if (i >= 0) { planDay = i; planOpen = i; }
  go("plan"); if (i >= 0) openSwap(i);
};

// Share (SHOP-8): as text, or as a link that carries the list.
ACT["list-share"] = () => {
  lineId = null;
  $("lineTitle").textContent = "Share the list";
  $("lineBody").innerHTML = `<p class="muted">Only what's still to buy is shared.</p>
    <div class="opts"><button class="opt" type="button" data-act="share-text"><b>Send as text</b><small>For a message or a notes app</small></button>
    <button class="opt" type="button" data-act="share-link"><b>Send as a link</b><small>Opens a list they can check off on their phone. Their checks stay on their phone.</small></button></div>`;
  $("lineDlg").showModal();
};
async function shareOut(data, copied) {
  try {
    if (navigator.share) { await navigator.share(data); $("lineDlg").close(); return; }
  } catch (e) { if (e && e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(data.url || data.text); $("lineDlg").close(); toast(copied); }
  catch (e) { showNotice("Couldn't share or copy the list on this phone. Try Send as text again, or copy it by hand."); }
}
ACT["share-text"] = () => shareOut({ title: listTitle(S.list), text: MP.toText(S.list, foods, listTitle(S.list)) }, "List copied. Paste it into a message.");
ACT["share-link"] = () => {
  const url = location.origin + location.pathname + "#list=" + MP.encodeShare(MP.shareData(S.list, foods, listTitle(S.list)));
  shareOut({ title: listTitle(S.list), url }, "Link copied. Paste it into a message.");
};

// A list someone shared with this phone: checkable, kept here, never touches the pantry.
function takeShareLink() {
  if (!location.hash.startsWith("#list=")) return false;
  try {
    const d = MP.decodeShare(location.hash.slice(6));
    S.shared = { t: d.t, g: d.g, checked: [], at: Date.now() }; save();
    // On a set-up phone the list opens over Shop, so Back goes to the family's own list.
    if (S.settings.setupDone) {
      history.replaceState({ page: "shop", depth: 0 }, "", "#shop");
      history.pushState({ page: "shared", from: "shop", depth: 1 }, "", "#shared");
    } else history.replaceState({ page: "shared", depth: 0 }, "", "#shared");
    showPage("shared");
  } catch (e) {
    history.replaceState({ page: "plan", depth: 0 }, "", location.pathname);
    const h = parseHash(); showPage(h.name, h.param);
    showNotice(e.message);
  }
  return true;
}
function drawShared() {
  const sh = S.shared;
  $("sharedBack").hidden = !S.settings.setupDone;
  if (!sh) { $("sharedSub").textContent = ""; $("sharedBody").innerHTML = `<p class="muted">No shared list on this phone.</p>`; return; }
  $("sharedSub").textContent = sh.t;
  const done = new Set(sh.checked);
  $("sharedBody").innerHTML = `<p class="hint muted">Checks here stay on this phone.</p>` +
    sh.g.map((g, gi) => `<div class="group"><h2>${esc(g[0])}</h2><div class="rows">${g[1].map((l, li) => {
      const k = gi + "." + li;
      return `<div class="line"><button class="check" type="button" data-act="s-check" data-k="${k}" aria-pressed="${done.has(k)}"><span class="box" aria-hidden="true">✓</span><span class="t"><b>${esc(l[0])}</b>${l[1] ? `<small>${esc(l[1])}</small>` : ""}</span></button></div>`;
    }).join("")}</div></div>`).join("") +
    `<div class="btns">${S.settings.setupDone ? "" : `<button class="btn primary" type="button" data-act="s-setup">Set up the app for your family</button>`}
      <button class="btn" type="button" data-act="s-remove">Remove this list</button></div>`;
}
ACT["s-check"] = a => keepFocus(a, () => {
  const k = a.dataset.k, c = S.shared.checked;
  S.shared.checked = c.includes(k) ? c.filter(x => x !== k) : [...c, k];
  save(); drawShared();
});
ACT["s-remove"] = async () => {
  if (!(await confirmBox("Remove this list?", "The shared list and its checks are removed from this phone.", "Remove"))) return;
  S.shared = null; save();
  if (S.settings.setupDone) back(); else { history.replaceState({ page: "setup", depth: 0 }, "", location.pathname); showPage("setup"); }
};
ACT["s-setup"] = () => { history.pushState({ page: "setup", depth: 0 }, "", location.pathname); showPage("setup"); };

/* ========== Recipes (REC-1 to REC-9) ========== */
const recipeList = () => MP.allRecipes(MP.STARTER_RECIPES, S.recipes);
const recipeById = id => recipeList().find(r => r.id === id);
const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
const ingText = i => i.as || lower(nameOf(i.foodId));
let recipeFilter = "all";

function recipeMeta(r) {
  return [`${r.minutes} min`, `Serves ${r.servings}`, r.leftovers ? "Leftovers" : ""].filter(Boolean).join(" · ");
}
function drawRecipes() {
  const q = MP.normName($("recipeSearch").value);
  document.querySelectorAll("[data-act=rfilter]").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === recipeFilter));
  let list = recipeList();
  if (recipeFilter === "fav") list = list.filter(r => MP.ratingOf(S.ratings, r.id) === "fav");
  if (recipeFilter === "own") list = list.filter(r => r.own);
  if (q) list = list.filter(r => MP.normName(r.name).includes(q) || r.ingredients.some(i => MP.normName(nameOf(i.foodId)).includes(q)));
  list.sort((a, b) => a.name.localeCompare(b.name));
  $("recipeCount").textContent = plural(list.length, "dinner");
  $("recipeList").hidden = !list.length;
  $("recipeEmpty").hidden = !!list.length;
  if (!list.length) {
    $("recipeEmptyTitle").textContent = q ? "No dinners match" : recipeFilter === "fav" ? "No favorites yet" : "No recipes of your own yet";
    $("recipeEmptyText").textContent = q ? "Try another word, or clear the search." : recipeFilter === "fav"
      ? "Open a recipe and mark it Favorite. The planner picks favorites more often." : "Tap Add recipe to add a dinner your family makes.";
  }
  $("recipeList").innerHTML = list.map(r => {
    const rate = MP.ratingOf(S.ratings, r.id);
    const sf = MP.safety(r, foods, S.settings);
    const chips = [sf.blocked || sf.noSafePrep ? `<span class="chip warn">${sf.noSafePrep && !sf.blocked ? "Not safe for under-4s" : "Breaks your rules"}</span>` : "",
      rate === "fav" ? `<span class="chip ok">Favorite</span>` : rate === "no" ? `<span class="chip fact">Don't plan</span>` : ""].join("");
    return `<div class="item"><button class="row" type="button" data-go="recipe" data-param="${esc(r.id)}"><b>${esc(r.name)}</b><span>${recipeMeta(r)}${r.own ? (r.replaces ? " · Your version" : " · Yours") : ""}</span></button>${chips ? `<span class="side">${chips}</span>` : ""}</div>`;
  }).join("");
}
INPUT.rsearch = () => drawRecipes();
ACT.rfilter = a => { recipeFilter = a.dataset.v; drawRecipes(); };

function drawRecipe(id) {
  const r = recipeById(id);
  if (!r) { $("h-recipe").textContent = "Recipe not found"; $("recipeFacts").innerHTML = ""; $("recipeBody").innerHTML = `<p class="muted">It may have been deleted.</p>`; return; }
  const rate = MP.ratingOf(S.ratings, r.id);
  const sf = MP.safety(r, foods, S.settings);
  const pantry = new Map(S.pantry.map(i => [i.foodId, i.status]));
  const part = fid => fid ? esc(nameOf(fid)) : "None. The planner adds a simple side.";
  $("h-recipe").textContent = r.name;
  document.title = `${r.name} · Meal Planner`;
  $("recipeFacts").innerHTML = [`<span class="chip fact">${r.minutes} min hands-on</span>`, r.totalMin && r.totalMin > r.minutes ? `<span class="chip fact">Ready in ${r.totalMin >= 120 ? Math.round(r.totalMin / 60) + " hours" : r.totalMin + " min"}</span>` : "",
    `<span class="chip fact">Serves ${r.servings}</span>`, r.leftovers ? `<span class="chip info">Good for leftovers</span>` : ""].join("");
  const warn = [];
  if (sf.blocked) warn.push(`<p class="note warn">${esc(sf.blocked)}. The planner won't pick this dinner.</p>`);
  if (sf.noSafePrep) warn.push(`<p class="note warn">Has a food that isn't safe for your youngest, and there's no safe way to prepare it. The planner won't pick this dinner.</p>`);
  if (sf.leaveOut.length) warn.push(`<p class="note info">Leave out the ${sf.leaveOut.map(f => esc(lower(nameOf(f)))).join(" and ")}: ${esc(lower(MP.blockedBy(foods.byId(sf.leaveOut[0]), S.settings)))}.</p>`);
  const toddler = MP.hasToddler(S.settings) && (r.toddler || sf.hazards.length) ? `<div class="card"><h2>For the toddler</h2>
    ${r.toddler ? `<p>${esc(r.toddler)}</p>` : ""}
    ${sf.hazards.length ? `<dl class="parts">${sf.hazards.map(h => `<dt>${esc(nameOf(h.foodId))}</dt><dd>${esc(cap(h.note))}</dd>`).join("")}</dl>` : ""}</div>` : "";
  $("recipeBody").innerHTML = warn.join("") + `
    <div class="field"><span class="lbl">How do you like it?</span><div class="seg" role="group" aria-label="Rating">${MP.RATINGS.map(x => `<button type="button" data-act="rate" data-v="${x.id}" aria-pressed="${rate === x.id}">${x.label}</button>`).join("")}</div>
      <span class="hint">${rate === "fav" ? "The planner picks favorites more often." : rate === "no" ? "The planner never picks this one. You can still choose it yourself." : "Favorites are picked more often; Don't plan is never picked."}</span></div>
    <div class="card"><h2>On the plate</h2><dl class="parts"><dt>Protein</dt><dd>${part(r.protein)}</dd><dt>Starch</dt><dd>${part(r.starch)}</dd><dt>Vegetable</dt><dd>${part(r.veg)}</dd></dl></div>
    ${toddler}
    <div class="card"><h2>Ingredients</h2><ul class="ings">${r.ingredients.map(i => {
      const st = pantry.get(i.foodId);
      return `<li><span>${i.amount ? `<b>${esc(i.amount)}</b> ` : ""}${esc(ingText(i))}${i.optional ? ` <span class="muted">(optional)</span>` : ""}</span>${st ? `<span class="chip ${st === "have" ? "ok" : "warn"}">${MP.STATUS_LABEL[st]}</span>` : ""}</li>`;
    }).join("")}</ul></div>
    ${r.steps.length ? `<div class="card"><h2>Steps</h2><ol class="method">${r.steps.map(x => `<li>${esc(x)}</li>`).join("")}</ol></div>` : ""}
    <div class="btns"><button class="btn" type="button" data-go="edit" data-param="${esc(r.id)}">Edit recipe</button>
      ${r.own && !r.replaces ? `<button class="btn" type="button" data-act="r-delete">Delete recipe</button>` : ""}
      ${r.replaces ? `<button class="btn" type="button" data-act="r-revert">Go back to the original</button>` : ""}</div>
    ${r.replaces ? `<p class="hint muted">This is your version of a starter recipe.</p>` : ""}`;
}
ACT.rate = a => keepFocus(a, () => {
  if (a.dataset.v === "ok") delete S.ratings[param]; else S.ratings[param] = a.dataset.v;
  save(); drawRecipe(param);
});
ACT["r-delete"] = async () => {
  const r = recipeById(param);
  if (!(await confirmBox("Delete this recipe?", `${r.name} will be removed from this phone. This can't be undone.`, "Delete"))) return;
  S.recipes = S.recipes.filter(x => x.id !== r.id); delete S.ratings[r.id]; save();
  toast(`Deleted ${r.name}`); back();
};
ACT["r-revert"] = async () => {
  const r = recipeById(param);
  if (!(await confirmBox("Go back to the original?", "Your changes to this recipe will be removed. Its rating is kept.", "Use the original"))) return;
  S.recipes = S.recipes.filter(x => x.id !== r.id); save(); drawRecipe(param); toast("Back to the original");
};

// The editor works on a draft; nothing is saved until Save recipe (REC-2, REC-3, REC-5, REC-6, REC-7).
let draft = null, draftKey = null, edNew = null;
function enterEdit(p) {
  if (draftKey !== p || !draft) {
    const r = p !== "new" && recipeById(p);
    if (r) {
      draft = JSON.parse(JSON.stringify(r));
      draft.steps = r.steps.join("\n");
      if (!r.own) { draft.replaces = r.id; }
    } else {
      draft = { id: MP.newRecipeId(), name: "", minutes: 30, servings: 4, ingredients: [], steps: "", protein: "", starch: "", veg: "", leftovers: false, toddler: "" };
    }
    draftKey = p; edNew = null;
  }
  $("h-edit").textContent = p === "new" ? "New recipe" : draft.replaces ? "Edit your version" : "Edit recipe";
  drawEdit();
}
function drawEdit() {
  const d = draft;
  $("editBody").innerHTML = `
    <ul class="errs" id="edErrs" role="alert"></ul>
    ${d.replaces && !S.recipes.some(x => x.id === d.id) ? `<p class="note info">This is a starter recipe. Saving keeps your version; you can go back to the original any time.</p>` : ""}
    <div class="card">
      <label class="field"><span class="lbl">Name</span><input class="text" data-input="ed" data-k="name" value="${esc(d.name)}" maxlength="80" placeholder="Like Chicken quesadillas" autocomplete="off"></label>
      <div class="two">
        <label class="field"><span class="lbl">Hands-on minutes</span><input class="text" type="number" inputmode="numeric" min="1" max="600" data-input="ed" data-k="minutes" value="${esc(d.minutes)}"></label>
        <label class="field"><span class="lbl">Servings</span><input class="text" type="number" inputmode="numeric" min="1" max="24" data-input="ed" data-k="servings" value="${esc(d.servings)}"></label>
      </div>
      <span class="hint muted">Write it for your household, about 4 servings. Amounts are shown as you write them, never scaled.</span>
    </div>
    <div class="card"><h2>Ingredients</h2><div id="edIngs"></div>
      <label class="field"><span class="lbl">Add an ingredient</span><input class="text" type="search" id="edFind" data-input="ed-find" placeholder="Type a food, like rice" autocomplete="off"></label>
      <div class="sugg" id="edSugg"></div><div id="edNew"></div>
    </div>
    <div class="card"><h2>On the plate</h2><div id="edParts" class="page"></div>
      <label class="switch"><span><b>Good for leftovers</b><br><small class="muted">The plan cooks double and covers the next day's lunch.</small></span><input type="checkbox" data-change="ed-left" ${d.leftovers ? "checked" : ""}></label>
    </div>
    <div class="card">
      <label class="field"><span class="lbl">Steps</span><span class="hint">One step per line.</span><textarea class="text" data-input="ed" data-k="steps" rows="5">${esc(d.steps)}</textarea></label>
      <label class="field"><span class="lbl">Toddler prep notes</span><span class="hint">For example: set aside a portion before adding chili.</span><textarea class="text" data-input="ed" data-k="toddler" rows="2">${esc(d.toddler || "")}</textarea></label>
    </div>`;
  drawEdIngs(); drawEdParts();
}
function drawEdIngs() {
  $("edIngs").innerHTML = draft.ingredients.length ? draft.ingredients.map((i, n) => `<div class="edrow">
      <b>${esc(nameOf(i.foodId))}${i.optional ? ` <span class="muted">(optional)</span>` : ""}</b>
      <input class="text" data-input="ed-amt" data-i="${n}" value="${esc(i.amount || "")}" placeholder="Amount" aria-label="Amount of ${esc(nameOf(i.foodId))}" autocomplete="off">
      <button class="iconbtn" type="button" data-act="ed-rm" data-i="${n}" aria-label="Remove ${esc(nameOf(i.foodId))}">×</button></div>`).join("")
    : `<p class="hint muted">No ingredients yet.</p>`;
}
function drawEdParts() {
  const ids = [...new Set(draft.ingredients.map(i => i.foodId))];
  const opts = (k, none) => `${none ? `<option value="">${none}</option>` : `<option value="">Pick one</option>`}` +
    ids.map(id => `<option value="${esc(id)}" ${draft[k] === id ? "selected" : ""}>${esc(nameOf(id))}</option>`).join("");
  for (const k of ["protein", "starch", "veg"]) if (draft[k] && !ids.includes(draft[k])) draft[k] = "";
  $("edParts").innerHTML = ids.length ? `
    <label class="field"><span class="lbl">Protein</span><select class="text" data-change="ed-part" data-k="protein">${opts("protein")}</select></label>
    <label class="field"><span class="lbl">Starch</span><select class="text" data-change="ed-part" data-k="starch">${opts("starch")}</select></label>
    <label class="field"><span class="lbl">Vegetable</span><select class="text" data-change="ed-part" data-k="veg">${opts("veg", "None (the planner adds a side)")}</select></label>`
    : `<p class="hint muted">Add ingredients first, then pick the protein, starch and vegetable from them.</p>`;
}
INPUT.ed = i => { draft[i.dataset.k] = i.type === "number" ? (i.value === "" ? "" : Number(i.value)) : i.value; };
INPUT["ed-amt"] = i => { draft.ingredients[+i.dataset.i].amount = i.value; };
INPUT["ed-left"] = i => { draft.leftovers = i.checked; };
INPUT["ed-part"] = i => { draft[i.dataset.k] = i.value; };
ACT["ed-rm"] = a => { draft.ingredients.splice(+a.dataset.i, 1); drawEdIngs(); drawEdParts(); };
INPUT["ed-find"] = i => {
  edNew = null; $("edNew").innerHTML = "";
  const q = i.value;
  const hits = foods.search(q, { limit: 6, exclude: new Set(draft.ingredients.map(x => x.foodId)) });
  const exact = foods.all.some(f => MP.normName(f.name) === MP.normName(q));
  $("edSugg").innerHTML = hits.map(f => {
    const why = MP.blockedBy(f, S.settings);
    return `<button type="button" data-act="ed-add" data-id="${esc(f.id)}"><span><b>${esc(f.name)}</b></span>${why ? `<span class="chip warn">${esc(why)}</span>` : ""}</button>`;
  }).join("") + (q.trim() && !exact ? `<button type="button" class="new" data-act="ed-new">Add “${esc(q.trim())}” as a new food</button>` : "");
};
function edAdded(id) {
  draft.ingredients.push({ foodId: id, amount: "" });
  edNew = null; $("edNew").innerHTML = ""; $("edFind").value = ""; $("edSugg").innerHTML = "";
  drawEdIngs(); drawEdParts();
  const amt = document.querySelector(`#edIngs [data-i="${draft.ingredients.length - 1}"][data-input="ed-amt"]`);
  if (amt) amt.focus();
}
ACT["ed-add"] = a => edAdded(a.dataset.id);
// A food that isn't on the list: where it's kept and, once, the household's allergens (REC-9).
function drawEdNew() {
  const fam = S.settings.allergies;
  $("edSugg").innerHTML = "";
  $("edNew").innerHTML = `<div class="card"><h2>New food: ${esc(edNew.name)}</h2>
    <div class="field"><span class="lbl">Where do you keep it?</span><div class="seg" role="group" aria-label="Kept in">${MP.SPOTS.map(x => `<button type="button" data-act="ed-new-spot" data-v="${x.id}" aria-pressed="${edNew.spot === x.id}">${x.label}</button>`).join("")}</div></div>
    ${fam.length ? `<div class="field"><span class="lbl">Does it contain any of these?</span><span class="hint">Asked once, so the planner can keep everyone safe.</span>
      <div class="toggles">${fam.map(x => `<button class="tog" type="button" data-act="ed-new-alg" data-v="${x}" aria-pressed="${edNew.allergens.includes(x)}">${MP.ALLERGENS.find(y => y.id === x).label}</button>`).join("")}</div></div>` : ""}
    <span class="err" id="edNewErr" role="alert"></span>
    <div class="btns"><button class="btn primary" type="button" data-act="ed-new-save">Add food</button></div></div>`;
}
ACT["ed-new"] = () => { edNew = { name: $("edFind").value.trim(), spot: "pantry", allergens: [] }; drawEdNew(); };
ACT["ed-new-spot"] = a => { edNew.spot = a.dataset.v; keepFocus(a, drawEdNew); };
ACT["ed-new-alg"] = a => { const v = a.dataset.v; edNew.allergens = edNew.allergens.includes(v) ? edNew.allergens.filter(x => x !== v) : [...edNew.allergens, v]; keepFocus(a, drawEdNew); };
ACT["ed-new-save"] = () => {
  let food;
  try { food = MP.makeCustomFood(edNew.name, edNew, foods); }
  catch (e) { $("edNewErr").textContent = e.message; return; }
  S.customFoods = [...S.customFoods, food]; foods.add(food); save();
  edAdded(food.id);
};
ACT["ed-save"] = () => {
  const problems = MP.validateRecipe(draft, foods);
  if (problems.length) {
    $("edErrs").innerHTML = problems.map(x => `<li>${esc(x)}</li>`).join("");
    window.scrollTo(0, 0); return;
  }
  const r = MP.cleanDraft(draft, foods);
  const isNew = draftKey === "new";
  S.recipes = S.recipes.some(x => x.id === r.id) ? S.recipes.map(x => (x.id === r.id ? r : x)) : [...S.recipes, r];
  if (!save()) return;
  draft = null; draftKey = null;
  toast("Recipe saved");
  if (isNew) { window.addEventListener("popstate", () => go("recipe", r.id), { once: true }); history.back(); }
  else back();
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
  $("restoreFile").value = "";   // so the same file can be picked again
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

// Open on the page in the address (a reload keeps you on, say, Pantry). A stacked page opens over
// its tab: a recipe over Recipes, Settings over Plan.
if (!takeShareLink()) {
  const { name, param: p } = parseHash();
  if (name === "shared" && !S.settings.setupDone) {
    history.replaceState({ page: name, depth: 0 }, "", hashOf(name));
  } else if (OVER.includes(name)) {
    const tab = name === "recipe" || name === "edit" ? "recipes" : name === "shared" ? "shop" : "plan";
    history.replaceState({ page: tab, depth: 0 }, "", hashOf(tab));
    history.pushState({ page: name, param: p, from: tab, depth: 1 }, "", hashOf(name, p));
  } else {
    history.replaceState({ page: name, depth: 0 }, "", hashOf(name));
  }
  showPage(name, p, false);
}
})();

// Started cleanly: tell the start-up guard in index.html, and allow an automatic repair again next time.
window.__mp.ok = true;
try { sessionStorage.removeItem("mp-autorepair"); } catch (e) {}
