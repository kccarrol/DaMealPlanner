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
const APP_VERSION = "1";
{
  const page = document.querySelector('meta[name="app-version"]');
  if (!page || page.content !== APP_VERSION) throw new Error(`index.html and app.js are from different versions (${page ? page.content : "older"} and ${APP_VERSION}).`);
  // Each helper file must have loaded; name the first one that didn't.
  const need = { "foodList.js": "FOOD_LIST", "foods.js": "createFoods", "store.js": "createStore" };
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
// Settings sits on top of a tab: Back (or the back gesture) returns to that tab.
const TABS = ["plan", "shop", "pantry", "recipes"];
const PAGES = [...TABS, "settings"];
const TITLES = { plan: "This week", shop: "Shopping list", pantry: "Pantry", recipes: "Recipes", settings: "Settings" };
let page = "plan";
const pageFromHash = () => { const h = location.hash.slice(1); return PAGES.includes(h) ? h : "plan"; };

if ("scrollRestoration" in history) history.scrollRestoration = "manual";
function showPage(name, focus = true) {
  page = name;
  for (const p of PAGES) $("scr-" + p).hidden = p !== name;
  const under = name === "settings" ? ((history.state && history.state.from) || "plan") : name;
  document.querySelectorAll("[data-tab]").forEach(t => {
    if (t.dataset.tab === under) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
  });
  $("settingsBtn").hidden = name === "settings";
  document.title = name === "plan" ? "Meal Planner" : `${TITLES[name]} · Meal Planner`;
  window.scrollTo(0, 0);
  if (ENTER[name]) ENTER[name]();
  const h1 = $("scr-" + name).querySelector("h1");
  if (focus && h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
}
function go(name) {
  if (name === "settings") {
    if (page === "settings") return;
    history.pushState({ page: name, from: page }, "", "#settings");
  } else {
    history.replaceState({ page: name }, "", name === "plan" ? location.pathname : "#" + name);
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
    if (page === "settings" && history.state && history.state.from) {
      const name = t.dataset.tab;
      window.addEventListener("popstate", () => go(name), { once: true });
      history.back();
      return;
    }
    go(t.dataset.tab);
    return;
  }
  if (e.target.closest("[data-back]")) back();
});

const ENTER = {
  pantry() { $("foodCount").textContent = `The built-in food list has ${foods.all.length} foods to pick from.`; },
  settings: drawSettings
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
  if (first === "settings") {
    history.replaceState({ page: "plan" }, "", location.pathname);
    history.pushState({ page: "settings", from: "plan" }, "", "#settings");
  } else {
    history.replaceState({ page: first }, "", first === "plan" ? location.pathname : "#" + first);
  }
  showPage(first, false);
}
})();

// Started cleanly: tell the start-up guard in index.html, and allow an automatic repair again next time.
window.__mp.ok = true;
try { sessionStorage.removeItem("mp-autorepair"); } catch (e) {}
