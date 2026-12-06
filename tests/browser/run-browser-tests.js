/* Meal Planner browser tests (Playwright, headless Chromium).
   Run from the repo folder:   node tests/browser/run-browser-tests.js            (all suites)
                               node tests/browser/run-browser-tests.js tabs offline
                               node tests/browser/run-browser-tests.js --list
   Needs the playwright npm package and its Chromium. Serves the app folder on a local port.
   Screenshots of the layout suite go to test-results/ (ignored by git). Exit code 1 on failure. */
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "test-results");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".css": "text/css" };

// A tiny static server. `override` lets a test serve different content for one path.
let override = {};
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (override[p] != null) { res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "text/plain" }); res.end(override[p]); return; }
  const file = path.join(ROOT, p === "/" ? "index.html" : p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" });
  fs.createReadStream(file).pipe(res);
});

let BASE, browser;
async function newPage(opts = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, acceptDownloads: true }, opts));
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") page.errors.push(m.text()); });
  return { ctx, page };
}
// A phone that has finished first-time setup, optionally with more saved data.
async function setUp(page, extra = {}) {
  await page.addInitScript(d => {
    if (!localStorage.getItem("meal-planner-data")) localStorage.setItem("meal-planner-data", JSON.stringify(d));
  }, Object.assign({ schema: 1, settings: { setupDone: true } }, extra));
}
const visible = (page, id) => page.locator("#" + id).isVisible();
const currentTab = page => page.locator('[data-tab][aria-current="page"]').getAttribute("data-tab");

const SUITES = {
  async startup() {
    const fresh = await newPage();
    await fresh.page.goto(BASE + "#pantry");
    assert.ok(await visible(fresh.page, "scr-setup"), "a new phone opens on setup");
    assert.ok(!(await visible(fresh.page, "tabbar")), "no tabs during setup");
    await fresh.ctx.close();

    const { ctx, page } = await newPage();
    await setUp(page);
    await page.goto(BASE);
    await page.waitForFunction(() => window.__mp && window.__mp.ok);
    assert.ok(await visible(page, "scr-plan"), "opens on Plan");
    assert.equal(await page.title(), "Meal Planner");
    assert.ok(!(await page.locator(".bootfail").count()), "no start-up failure");
    assert.deepEqual(page.errors, []);
    await ctx.close();

    // Mismatched files: app.js claiming version 999 against index.html's 1 -> the Repair message.
    // (As if the one automatic repair already ran, so the message shows instead of a reload.)
    const c = await newPage();
    override["/app.js"] = fs.readFileSync(path.join(ROOT, "app.js"), "utf8").replace(/const APP_VERSION = "\d+"/, 'const APP_VERSION = "999"');
    await c.page.addInitScript(() => sessionStorage.setItem("mp-autorepair", "1"));
    await c.page.goto(BASE);
    await c.page.locator(".bootfail").waitFor();
    assert.match(await c.page.locator(".bootfail").innerText(), /couldn't start[\s\S]*different versions/);
    override = {};
    await c.ctx.close();
  },

  async tabs() {
    const { ctx, page } = await newPage();
    await setUp(page);
    await page.goto(BASE);
    for (const [tab, h] of [["shop", "Shopping list"], ["pantry", "Pantry"], ["recipes", "Recipes"], ["plan", "This week"]]) {
      await page.click(`[data-tab="${tab}"]`);
      assert.ok(await visible(page, "scr-" + tab), tab + " shows");
      assert.equal(await currentTab(page), tab);
      assert.equal(await page.locator(`#scr-${tab} h1`).innerText(), h);
    }
    // A reload keeps the page.
    await page.click('[data-tab="pantry"]');
    assert.ok(page.url().endsWith("#pantry"));
    await page.reload();
    assert.ok(await visible(page, "scr-pantry"), "reload stays on Pantry");
    // Settings opens over the tab; Back and the back gesture return to it.
    await page.click("#settingsBtn");
    assert.ok(await visible(page, "scr-settings"));
    assert.equal(await currentTab(page), "pantry", "tab under Settings stays marked");
    await page.click("#scr-settings [data-back]");
    assert.ok(await visible(page, "scr-pantry"), "Back returns to Pantry");
    await page.click("#settingsBtn");
    await page.goBack();
    assert.ok(await visible(page, "scr-pantry"), "back gesture returns to Pantry");
    // A tab tapped from Settings leaves Settings for good.
    await page.click("#settingsBtn");
    await page.click('[data-tab="shop"]');
    await page.waitForFunction(() => !document.getElementById("scr-shop").hidden);
    assert.ok(!(await visible(page, "scr-settings")));
    // Opening straight on #settings: Back goes to Plan.
    await page.goto(BASE + "#settings"); await page.reload();
    assert.ok(await visible(page, "scr-settings"));
    await page.click("#scr-settings [data-back]");
    await page.waitForFunction(() => !document.getElementById("scr-plan").hidden);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  },

  async layout() {
    fs.mkdirSync(OUT, { recursive: true });
    for (const scheme of ["light", "dark"]) for (const [w, h] of [[360, 740], [390, 844], [412, 915]]) {
      const { ctx, page } = await newPage({ viewport: { width: w, height: h }, colorScheme: scheme });
      await setUp(page, { pantry: [["rice", "have"], ["cilantro", "low"], ["peas", "have"], ["cumin", "out"], ["chickenBreast", "have"], ["spaghetti", "have"]]
        .map(([foodId, status]) => ({ foodId, status, staple: foodId === "rice" })) });
      await page.goto(BASE);
      await page.evaluate(() => document.fonts.ready);
      for (const tab of ["plan", "shop", "pantry", "recipes"]) {
        await page.click(`[data-tab="${tab}"]`);
        const m = await page.evaluate(() => {
          const nav = document.getElementById("tabbar").getBoundingClientRect();
          const small = [...document.querySelectorAll("button:not([tabindex='-1']), .tab")].filter(b => b.offsetParent)
            .map(b => b.getBoundingClientRect()).filter(r => r.height < 44 || r.width < 44).length;
          return { overflow: document.documentElement.scrollWidth > innerWidth, navBottom: nav.bottom, navLeft: nav.left, navRight: nav.right, small,
            bg: getComputedStyle(document.body).backgroundColor, font: getComputedStyle(document.body).fontFamily };
        });
        assert.ok(!m.overflow, `${scheme} ${w}x${h} ${tab}: sideways scroll`);
        assert.ok(m.navBottom <= h && m.navLeft >= 0 && m.navRight <= w, `${scheme} ${w}x${h}: tab bar off screen`);
        assert.equal(m.small, 0, `${scheme} ${w}x${h} ${tab}: a button smaller than 44 px`);
        assert.equal(m.bg, scheme === "light" ? "rgb(234, 244, 253)" : "rgb(17, 22, 29)", "theme background");
        assert.match(m.font, /^Inter/);
      }
      await page.click('[data-tab="plan"]');
      await page.screenshot({ path: path.join(OUT, `plan-${scheme}-${w}x${h}.png`) });
      await page.click('[data-tab="pantry"]');
      await page.screenshot({ path: path.join(OUT, `pantry-${scheme}-${w}x${h}.png`) });
      await page.click("#settingsBtn");
      await page.screenshot({ path: path.join(OUT, `settings-${scheme}-${w}x${h}.png`), fullPage: true });
      assert.ok(await page.evaluate(() => document.fonts.check("700 30px 'Space Grotesk'")), "Space Grotesk loaded");
      assert.deepEqual(page.errors, []);
      await ctx.close();
    }
  },

  async offline() {
    const { ctx, page } = await newPage();
    await setUp(page);
    await page.goto(BASE);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();   // now controlled by the service worker, which has cached the shell
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.__mp && window.__mp.ok);
    await page.click('[data-tab="pantry"]');
    assert.ok(await visible(page, "pantryEmpty"));
    assert.ok(await page.evaluate(() => document.fonts.check("15px Inter")), "fonts work offline");
    await page.goto(BASE + "#recipes");   // a fresh navigation while offline
    await page.waitForFunction(() => window.__mp && window.__mp.ok);
    assert.ok(await visible(page, "scr-recipes"));
    assert.deepEqual(page.errors.filter(e => !/ERR_INTERNET_DISCONNECTED/.test(e)), []);
    await ctx.close();
  },

  async backup() {
    const { ctx, page } = await newPage();
    await page.goto(BASE);
    // Put some data in, as later milestones will.
    await page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem("meal-planner-data") || "null") || { schema: 1 };
      d.pantry = [{ foodId: "rice", status: "low", staple: true }]; d.settings = Object.assign(d.settings || {}, { allergies: ["sesame"], setupDone: true });
      localStorage.setItem("meal-planner-data", JSON.stringify(d));
    });
    await page.reload();
    await page.click("#settingsBtn");
    assert.equal(await page.locator("#backupWhen").innerText(), "No backup yet");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exportBtn")]);
    assert.match(dl.suggestedFilename(), /^meal-planner-backup-\d{4}-\d\d-\d\d\.json$/);
    const file = path.join(OUT, dl.suggestedFilename());
    fs.mkdirSync(OUT, { recursive: true });
    await dl.saveAs(file);
    assert.match(await page.locator("#backupWhen").innerText(), /^Last backup: /);
    const saved = await page.evaluate(() => localStorage.getItem("meal-planner-data"));

    // Restore on a "new phone".
    const b = await newPage();
    await b.page.goto(BASE + "#settings"); await b.page.reload();
    await b.page.locator("#restoreFile").setInputFiles(file);
    await b.page.locator("#confirmDlg[open]").waitFor();
    await b.page.click("#confirmYes");
    await b.page.waitForEvent("load");
    assert.equal(await b.page.evaluate(() => localStorage.getItem("meal-planner-data")), saved, "restored data identical");

    // Cancel changes nothing; a wrong file gets a plain message.
    await b.page.goto(BASE + "#settings"); await b.page.reload();
    const before = await b.page.evaluate(() => localStorage.getItem("meal-planner-data"));
    await b.page.locator("#restoreFile").setInputFiles({ name: "notes.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') });
    await b.page.locator("#noticeBanner").waitFor();
    assert.match(await b.page.locator("#noticeText").innerText(), /isn't a Meal Planner backup/);
    await b.page.locator("#restoreFile").setInputFiles(file);
    await b.page.locator("#confirmDlg[open]").waitFor();
    await b.page.click("#confirmDlg button[value=no]");
    assert.equal(await b.page.evaluate(() => localStorage.getItem("meal-planner-data")), before);
    assert.deepEqual(page.errors, []); assert.deepEqual(b.page.errors, []);
    await ctx.close(); await b.ctx.close();
  },

  async setup() {
    const { ctx, page } = await newPage();
    await page.goto(BASE);
    const next = () => page.click("#setupNext");
    // Step 1: household. Defaults to 2 adults and a 2-year-old.
    assert.equal(await page.locator("#setupStep").textContent(), "Step 1 of 3");
    assert.equal(await page.locator("#setupHousehold output").first().innerText(), "2");
    assert.ok(!(await page.locator("#setupBack").isVisible()));
    await page.click('#setupHousehold [data-act="age"][data-d="-1"]');
    await page.click('#setupHousehold [data-act="child-add"]');
    await page.click('#setupHousehold [data-act="age"][data-i="1"][data-d="1"]');
    assert.equal(await page.locator('#setupHousehold .child output').nth(1).innerText(), "3");
    await page.click('#setupHousehold [data-act="child-rm"][data-i="1"]');
    await next();
    // Step 2: allergies and foods to avoid.
    assert.equal(await page.locator("#setupStep").textContent(), "Step 2 of 3");
    await page.click('#setupAllergies [data-act="nutfree"]');
    assert.equal(await page.locator('#setupAllergies [data-v="peanut"]').getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator('#setupAllergies [data-v="treeNut"]').getAttribute("aria-pressed"), "true");
    await page.fill("#setupAvoid [data-input=avoid]", "mushr");
    await page.click('#setupAvoid [data-act="avoid-add"][data-id="mushrooms"]');
    assert.match(await page.locator("#setupAvoid [data-role=avoid-list]").innerText(), /mushrooms/i);
    assert.equal(await page.locator("#setupAvoid [data-input=avoid]").inputValue(), "");
    // Back keeps what was chosen.
    await page.click("#setupBack");
    assert.equal(await page.locator('#setupHousehold .child output').first().innerText(), "1");
    await next(); await next();
    // Step 3: tap-to-select pantry (PAN-9).
    assert.equal(await page.locator("#setupStep").textContent(), "Step 3 of 3");
    assert.equal(await page.locator("#setupNext").innerText(), "Finish");
    for (const id of ["rice", "onion", "peas", "cumin"]) await page.click(`#setupPick [data-act="pick"][data-id="${id}"]`);
    await page.click('#setupPick [data-act="pick"][data-id="cumin"]');   // changed my mind
    await next();
    assert.ok(await visible(page, "scr-pantry"), "setup ends on Pantry");
    assert.ok(await visible(page, "tabbar"));
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")));
    assert.equal(d.settings.setupDone, true);
    assert.deepEqual(d.settings.children, [{ age: 1 }]);
    assert.deepEqual(d.settings.allergies.sort(), ["peanut", "treeNut"]);
    assert.deepEqual(d.settings.avoid, ["mushrooms"]);
    assert.deepEqual(d.pantry.map(i => i.foodId).sort(), ["onion", "peas", "rice"]);
    // A reload doesn't show setup again; Settings shows the same choices.
    await page.reload();
    assert.ok(await visible(page, "scr-pantry"));
    await page.click("#settingsBtn");
    assert.equal(await page.locator('#setAllergies [data-act="nutfree"]').getAttribute("aria-pressed"), "true");
    await page.click('#setWeek [data-act="wkmax"][data-d="-1"]');
    await page.selectOption("#setWeek select", "0");
    const d2 = await page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")).settings);
    assert.equal(d2.weeknightMax, 40); assert.equal(d2.shopDay, 0);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  },

  async pantry() {
    const { ctx, page } = await newPage();
    await setUp(page, { settings: { setupDone: true, allergies: ["sesame"] } });
    await page.goto(BASE + "#pantry");
    assert.ok(await visible(page, "pantryEmpty"));
    // Pick common foods (PAN-9 again, from the empty pantry).
    await page.click("#pantryEmpty [data-go=pick]");
    assert.ok(await visible(page, "scr-pick")); assert.ok(!(await visible(page, "tabbar")));
    assert.ok(await page.locator("#pickSave").isDisabled());
    await page.click('[data-act="pick"][data-id="rice"]');
    await page.click('[data-act="pick"][data-id="garlic"]');
    assert.equal(await page.locator("#pickSave").innerText(), "Add 2 foods to pantry");
    await page.click("#pickSave");
    assert.ok(await visible(page, "scr-pantry"));
    // Add with suggestions as you type (PAN-6).
    await page.click('[data-act="add-open"]');
    await page.fill("#addInput", "cilan");
    assert.equal(await page.locator("#addSugg button").first().innerText().then(t => t.split("\n")[0]), "Cilantro");
    await page.click('#addSugg [data-id="cilantro"]');
    assert.equal(await page.locator("#addInput").inputValue(), "");
    await page.fill("#addInput", "chicken bre"); await page.keyboard.press("Enter");   // Enter adds the top match
    await page.fill("#addInput", "rice");
    assert.match(await page.locator('#addSugg [data-id="rice"]').innerText(), /In your pantry · Have/);
    await page.fill("#addInput", "tahini");
    assert.match(await page.locator('#addSugg [data-id="tahini"]').innerText(), /Contains sesame/);
    // A food of your own: asks where it's kept and about the household's allergens (REC-9).
    await page.fill("#addInput", "Grandma's sesame dressing");
    await page.click('[data-act="add-new"]');
    await page.click('[data-act="new-spot"][data-v="fresh"]');
    await page.click('[data-act="new-alg"][data-v="sesame"]');
    await page.click('[data-act="new-save"]');
    await page.click('[data-act="add-close"]');
    let d = await page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")));
    assert.deepEqual(d.pantry.map(i => i.foodId).slice(0, 4).sort(), ["chickenBreast", "cilantro", "garlic", "rice"]);
    const own = d.customFoods[0];
    assert.equal(own.name, "Grandma's sesame dressing"); assert.equal(own.spot, "fresh"); assert.deepEqual(own.allergens, ["sesame"]); assert.equal(own.aisle, "other");
    // Grouped by storage spot (PAN-2).
    assert.deepEqual(await page.locator("#pantryList .group h2").allTextContents(), ["Fresh 4", "Pantry 1"]);
    // One tap per status change (PAN-3); Running low view (PAN-5).
    const pill = page.locator('#pantryList [data-act="cycle"][data-id="rice"]');
    await pill.click(); assert.equal(await pill.innerText(), "Low");
    await pill.click(); assert.equal(await pill.innerText(), "Out");
    await page.click('[data-act="cycle"][data-id="garlic"]');
    assert.equal(await page.locator("#lowTab").innerText(), "Running low (2)");
    await page.click("#lowTab");
    assert.deepEqual(await page.locator("#pantryList .row b").allInnerTexts(), ["Long-grain white rice", "Garlic"]);
    await page.click('[data-act="pfilter"][data-v="all"]');
    // Item sheet: staple, move to freezer, rename own food, remove (PAN-1, PAN-4).
    await page.click('[data-act="item-open"][data-id="chickenBreast"]');
    await page.check("[data-change=item-staple]");
    await page.click('[data-act="item-spot"][data-v="freezer"]');
    await page.click('[data-act="item-close"]');
    assert.deepEqual(await page.locator("#pantryList .group h2").allTextContents(), ["Fresh 3", "Freezer 1", "Pantry 1"]);
    assert.match(await page.locator('#pantryList [data-act="item-open"][data-id="chickenBreast"]').innerText(), /Staple/);
    await page.click(`[data-act="item-open"][data-id="${own.id}"]`);
    assert.match(await page.locator("#itemBody").innerText(), /Contains sesame\. The planner won't use it/);
    await page.fill("#renameInput", "cilantro");
    await page.click('[data-act="item-rename"]');
    assert.match(await page.locator("#renameErr").innerText(), /already in the food list/);
    await page.fill("#renameInput", "Sesame dressing");
    await page.click('[data-act="item-rename"]');
    await page.click('[data-act="item-close"]');
    assert.ok(await page.locator("#pantryList .row b", { hasText: "Sesame dressing" }).count());
    await page.click('[data-act="item-open"][data-id="garlic"]');
    await page.click('[data-act="item-remove"]');
    d = await page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")));
    assert.ok(!d.pantry.some(i => i.foodId === "garlic"));
    const ck = d.pantry.find(i => i.foodId === "chickenBreast");
    assert.equal(ck.staple, true); assert.equal(ck.spot, "freezer");
    assert.equal(d.customFoods[0].name, "Sesame dressing");
    // Survives a reload.
    await page.reload();
    assert.deepEqual(await page.locator("#pantryList .group h2").allTextContents(), ["Fresh 2", "Freezer 1", "Pantry 1"]);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  },

  async damaged() {
    const { ctx, page } = await newPage();
    await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("meal-planner-data", "{oops"); } });
    await page.goto(BASE);
    await page.locator("#noticeBanner").waitFor();
    assert.match(await page.locator("#noticeText").innerText(), /couldn't be read/);
    const keys = await page.evaluate(() => Object.keys(localStorage));
    assert.ok(keys.some(k => k.startsWith("meal-planner-data-damaged-")), "damaged copy kept");
    await ctx.close();
  }
};

(async () => {
  const args = process.argv.slice(2);
  if (args.includes("--list")) { console.log(Object.keys(SUITES).join("\n")); return; }
  const pick = args.length ? args : Object.keys(SUITES);
  for (const n of pick) if (!SUITES[n]) { console.log(`No suite called "${n}". Try --list.`); process.exit(2); }
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  BASE = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
  let failed = 0;
  for (const n of pick) {
    const t = Date.now();
    try { await SUITES[n](); console.log(`  ok   ${n} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
    catch (e) { failed++; console.log(`  FAIL ${n}\n       ${(e.stack || e.message).split("\n").slice(0, 14).join("\n       ")}`); }
  }
  await browser.close(); server.close();
  console.log(failed ? `\n${failed} of ${pick.length} suites failed.` : `\nAll ${pick.length} suites passed.`);
  process.exit(failed ? 1 : 0);
})();
