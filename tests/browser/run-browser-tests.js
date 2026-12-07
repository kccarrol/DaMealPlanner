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
      await page.screenshot({ path: path.join(OUT, `plan-start-${scheme}-${w}x${h}.png`) });
      await page.click('[data-act="plan-go"]');
      for (const v of ["week", "day"]) {   // both ways of showing the plan
        await page.click(`[data-act="plan-view"][data-v="${v}"]`);
        if (v === "week") await page.locator('#planBody [data-act="plan-open"]').last().click();   // with a day open
        const pm = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth,
          small: [...document.querySelectorAll("#scr-plan button")].filter(b => b.offsetParent).map(b => b.getBoundingClientRect()).filter(r => r.height < 44 || r.width < 44).length }));
        assert.ok(!pm.overflow, `${scheme} ${w}x${h} planned ${v}: sideways scroll`);
        assert.equal(pm.small, 0, `${scheme} ${w}x${h} planned ${v}: a button smaller than 44 px`);
        await page.screenshot({ path: path.join(OUT, `plan-${v}-${scheme}-${w}x${h}.png`), fullPage: true });
      }
      await page.click('#planBody [data-act="swap"]');
      await page.screenshot({ path: path.join(OUT, `swap-${scheme}-${w}x${h}.png`) });
      await page.click('#swapDlg [data-act="sheet-close"]');
      await page.click('[data-act="w-confirm"]');
      await page.click('[data-tab="shop"]');
      await page.locator("#shopBody .check").first().click();
      const sm = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth,
        small: [...document.querySelectorAll("#scr-shop button")].filter(b => b.offsetParent).map(b => b.getBoundingClientRect()).filter(r => r.height < 44 || r.width < 44).length }));
      assert.ok(!sm.overflow, `${scheme} ${w}x${h} shopping list: sideways scroll`);
      assert.equal(sm.small, 0, `${scheme} ${w}x${h} shopping list: a button smaller than 44 px`);
      await page.screenshot({ path: path.join(OUT, `shop-${scheme}-${w}x${h}.png`) });
      await page.screenshot({ path: path.join(OUT, `shop-full-${scheme}-${w}x${h}.png`), fullPage: true });
      await page.click('[data-tab="pantry"]');
      await page.screenshot({ path: path.join(OUT, `pantry-${scheme}-${w}x${h}.png`) });
      await page.click('[data-tab="recipes"]');
      await page.screenshot({ path: path.join(OUT, `recipes-${scheme}-${w}x${h}.png`) });
      await page.click('#recipeList [data-param="chickenStirFry"]');
      const ov = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.ok(!ov, `${scheme} ${w}x${h} recipe: sideways scroll`);
      await page.screenshot({ path: path.join(OUT, `recipe-${scheme}-${w}x${h}.png`), fullPage: true });
      await page.click('#recipeBody [data-go="edit"]');
      await page.screenshot({ path: path.join(OUT, `edit-${scheme}-${w}x${h}.png`), fullPage: true });
      await page.click("#scr-edit [data-back]");
      await page.click("#scr-recipe [data-back]");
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
    assert.ok(await visible(page, "scr-plan"), "setup ends on Plan (SET-6)");
    assert.equal(await page.locator('#planBody [data-act="plan-go"]').innerText(), "Plan my week");
    assert.ok(await visible(page, "tabbar"));
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")));
    assert.equal(d.settings.setupDone, true);
    assert.deepEqual(d.settings.children, [{ age: 1 }]);
    assert.deepEqual(d.settings.allergies.sort(), ["peanut", "treeNut"]);
    assert.deepEqual(d.settings.avoid, ["mushrooms"]);
    assert.deepEqual(d.pantry.map(i => i.foodId).sort(), ["onion", "peas", "rice"]);
    // A reload doesn't show setup again; Settings shows the same choices.
    await page.reload();
    assert.ok(await visible(page, "scr-plan"));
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
    const riceIs = v => page.locator('#pantryList [data-act="pstatus"][data-id="rice"][aria-pressed="true"]').innerText().then(t => assert.equal(t, v));
    await riceIs("Have");
    await page.click('#pantryList [data-act="pstatus"][data-id="rice"][data-v="low"]'); await riceIs("Low");
    await page.click('#pantryList [data-act="pstatus"][data-id="rice"][data-v="out"]'); await riceIs("Out");
    await page.click('[data-act="pstatus"][data-id="garlic"][data-v="low"]');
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

  async recipes() {
    const { ctx, page } = await newPage();
    await setUp(page, { settings: { setupDone: true, children: [{ age: 2 }], allergies: ["milk"] }, pantry: [{ foodId: "rice", status: "have", staple: false }, { foodId: "cod", status: "low", staple: false }] });
    await page.goto(BASE + "#recipes");
    const data = () => page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")));
    // The starter set (REC-1), searchable by name or ingredient.
    assert.equal(await page.locator("#recipeCount").innerText(), "27 dinners");
    await page.fill("#recipeSearch", "salmon");
    assert.deepEqual(await page.locator("#recipeList .row b").allInnerTexts(), ["Teriyaki salmon, rice & green beans"]);
    await page.fill("#recipeSearch", "lentils");
    assert.equal(await page.locator("#recipeList .row").count(), 1);
    await page.fill("#recipeSearch", "");
    // Household rules mark recipes that break them (milk allergy).
    assert.match(await page.locator("#recipeList .item", { hasText: "Mac & cheese" }).innerText(), /Breaks your rules/);
    // A recipe page: facts, parts, toddler notes, pantry status, steps (REC-3, REC-5, REC-7).
    await page.click('#recipeList [data-param="crispyFish"]');
    assert.ok(await visible(page, "scr-recipe")); assert.ok(page.url().endsWith("#recipe/crispyFish"));
    assert.equal(await page.locator("#h-recipe").innerText(), "Crispy baked fish with rice & peas");
    const body = await page.locator("#recipeBody").innerText();
    assert.match(body, /Protein\s+Cod/); assert.match(body, /Starch\s+Long-grain white rice/); assert.match(body, /Vegetable\s+Frozen peas/);
    assert.match(body, /For the toddler[\s\S]*Flake and check for bones/);
    assert.match(body, /Contains milk \(butter\)\. The planner won't pick this dinner/);
    assert.match(await page.locator("#recipeBody .ings").innerText(), /1 1\/2 cups long-grain rice\s+Have/);
    assert.match(await page.locator("#recipeBody .ings").innerText(), /1 lb cod fillets\s+Low/);
    // Rating (REC-8).
    await page.click('[data-act="rate"][data-v="fav"]');
    assert.equal((await data()).ratings.crispyFish, "fav");
    await page.click("#scr-recipe [data-back]");
    assert.ok(await visible(page, "scr-recipes"));
    await page.click('[data-act="rfilter"][data-v="fav"]');
    assert.deepEqual(await page.locator("#recipeList .row b").allInnerTexts(), ["Crispy baked fish with rice & peas"]);
    await page.click('[data-act="rfilter"][data-v="own"]');
    assert.match(await page.locator("#recipeEmptyTitle").innerText(), /No recipes of your own/);
    await page.click('[data-act="rfilter"][data-v="all"]');
    // Editing a starter keeps the family's version; going back to the original removes it (REC-2).
    await page.click('#recipeList [data-param="friedRice"]');
    await page.click('#recipeBody [data-go="edit"]');
    assert.ok(await visible(page, "scr-edit")); assert.ok(!(await visible(page, "tabbar")));
    await page.fill('[data-input="ed"][data-k="name"]', "Our fried rice");
    await page.click('[data-act="ed-save"]');
    assert.ok(await visible(page, "scr-recipe"));
    assert.equal(await page.locator("#h-recipe").innerText(), "Our fried rice");
    let d = await data();
    assert.equal(d.recipes.length, 1); assert.equal(d.recipes[0].id, "friedRice"); assert.equal(d.recipes[0].replaces, "friedRice");
    await page.click('[data-act="r-revert"]'); await page.click("#confirmYes");
    await page.waitForFunction(() => document.getElementById("h-recipe").textContent === "Veggie fried rice with egg");
    assert.equal((await data()).recipes.length, 0);
    await page.click("#scr-recipe [data-back]");
    // A new recipe: checked in plain words, then saved (REC-2, REC-3, REC-5, REC-6).
    await page.click('#scr-recipes [data-go="edit"]');
    assert.equal(await page.locator("#h-edit").innerText(), "New recipe");
    await page.click('[data-act="ed-save"]');
    assert.match(await page.locator("#edErrs").innerText(), /Give the recipe a name[\s\S]*Add at least one ingredient/);
    await page.fill('[data-input="ed"][data-k="name"]', "Bean quesadillas");
    await page.fill('[data-input="ed"][data-k="minutes"]', "15");
    for (const [q, id, amt] of [["black be", "blackBeans", "1 can"], ["flour tort", "flourTortilla", "8"], ["red bell", "redPepper", "1"]]) {
      await page.fill("#edFind", q);
      await page.click(`#edSugg [data-id="${id}"]`);
      await page.keyboard.type(amt);
    }
    await page.fill("#edFind", "Smoked hot salsa");
    await page.click('[data-act="ed-new"]');
    await page.click('[data-act="ed-new-alg"][data-v="milk"]');
    await page.click('[data-act="ed-new-save"]');
    await page.selectOption('[data-k="protein"]', "blackBeans");
    await page.selectOption('[data-k="starch"]', "flourTortilla");
    await page.selectOption('[data-k="veg"]', "redPepper");
    await page.check('[data-change="ed-left"]');
    await page.fill('[data-input="ed"][data-k="steps"]', "Fill the tortillas.\nCook 3 minutes a side.");
    await page.fill('[data-input="ed"][data-k="toddler"]', "Cut into strips.");
    await page.click('[data-act="ed-save"]');
    await page.waitForFunction(() => !document.getElementById("scr-recipe").hidden && document.getElementById("h-recipe").textContent === "Bean quesadillas");
    d = await data();
    const mine = d.recipes.find(r => r.name === "Bean quesadillas");
    assert.equal(mine.minutes, 15); assert.equal(mine.kind, "beans"); assert.equal(mine.leftovers, true);
    assert.deepEqual(mine.ingredients.slice(0, 3).map(i => [i.foodId, i.amount]), [["blackBeans", "1 can"], ["flourTortilla", "8"], ["redPepper", "1"]]);
    assert.deepEqual(d.customFoods[0].allergens, ["milk"]);
    assert.match(await page.locator("#recipeBody").innerText(), /Contains milk \(smoked hot salsa\)/);
    // Back from the new recipe goes to the list, not the editor.
    await page.click("#scr-recipe [data-back]");
    assert.ok(await visible(page, "scr-recipes"));
    assert.equal(await page.locator("#recipeCount").innerText(), "28 dinners");
    // A tab from a stacked page leaves it; a reload on a recipe opens it over Recipes.
    await page.click('#recipeList [data-param="meatloaf"]');
    await page.click('[data-tab="pantry"]');
    await page.waitForFunction(() => !document.getElementById("scr-pantry").hidden);
    await page.goto(BASE + "#recipe/potRoast"); await page.reload();
    assert.equal(await page.locator("#h-recipe").innerText(), "Slow-cooker pot roast with potatoes & carrots");
    assert.match(await page.locator("#recipeFacts").innerText(), /Ready in 8 hours/);
    await page.click("#scr-recipe [data-back]");
    await page.waitForFunction(() => !document.getElementById("scr-recipes").hidden);
    // Delete your own recipe.
    await page.click('#recipeList .row:has-text("Bean quesadillas")');
    await page.click('[data-act="r-delete"]'); await page.click("#confirmYes");
    await page.waitForFunction(() => !document.getElementById("scr-recipes").hidden);
    assert.equal((await data()).recipes.length, 0);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  },

  // M3: the Plan screen (PLAN-1 to PLAN-13).
  async plan() {
    const { ctx, page } = await newPage();
    await setUp(page, { settings: { setupDone: true, children: [{ age: 2 }], allergies: ["fish"], avoid: ["mushrooms"], shopDay: 6, weeknightMax: 45 },
      pantry: [{ foodId: "rice", status: "have", staple: true }, { foodId: "chickenThighs", status: "have", staple: false }],
      ratings: { meatloaf: "no" } });
    await page.goto(BASE);
    const data = () => page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")));
    // One tap plans the week (PLAN-12); the summary shows dinners and foods to buy (PLAN-13).
    await page.click('[data-act="plan-go"]');
    const showDay = async i => { await page.click('[data-act="plan-view"][data-v="day"]'); await page.click(`[data-act="plan-pick-day"][data-i="${i}"]`); };
    await page.click('[data-act="plan-view"][data-v="week"]');
    assert.match(await page.locator("#planBody .wk-sum").innerText(), /7 dinners planned · \d+ foods? to buy/);
    let d = await data();
    assert.equal(d.plan.nights.length, 7);
    assert.equal(new Date(d.plan.start + "T12:00:00").getDay(), 6, "week starts on the shopping day");
    const ids = d.plan.nights.map(n => n.recipeId);
    assert.equal(new Set(ids).size, 7, "no dinner twice");
    assert.ok(!ids.includes("meatloaf"), "Don't plan is respected");
    assert.ok(!ids.some(id => ["crispyFish", "teriyakiSalmon"].includes(id)), "fish allergy is a hard rule");
    assert.equal(await page.locator("#planBody .wday").count(), 7);
    // Week view: tapping a dinner opens that day's details in place, staying on the Week view.
    const row2 = page.locator("#planBody .wday >> nth=2");
    await row2.locator('[data-act="plan-open"]').last().click();
    assert.equal(await page.locator('[data-act="plan-view"][data-v="week"]').getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#planBody .wmore").count(), 1, "one day open");
    assert.equal(await row2.locator('[data-act="plan-open"]').last().getAttribute("aria-expanded"), "true");
    assert.match(await row2.locator(".wmore").innerText(), /Open recipe[\s\S]*Swap[\s\S]*Move[\s\S]*Not cooking/);
    // Swap: a few ranked choices with what they change (PLAN-6).
    await row2.locator('[data-act="swap"]').click();
    const opts = page.locator('#swapBody [data-act="swap-to"]');
    assert.ok((await opts.count()) >= 3, "at least 3 choices");
    assert.match(await opts.first().innerText(), /to buy|No extra foods/);
    const chosen = await opts.first().getAttribute("data-id");
    await opts.first().click();
    d = await data();
    assert.equal(d.plan.nights[2].recipeId, chosen);
    assert.equal(d.plan.nights[2].picked, true);
    assert.match(await row2.innerText(), /You picked/);
    assert.equal(await page.locator("#planBody .wmore").count(), 1, "the day stays open after a swap");
    await row2.locator('[data-act="plan-open"]').last().click();
    assert.equal(await page.locator("#planBody .wmore").count(), 0, "tapping again closes it");
    // Day view: the 7-day strip picks a day.
    await showDay(2);
    assert.equal(await page.locator("#planBody .daystrip button").count(), 7);
    assert.equal(await page.locator('[data-act="plan-pick-day"][data-i="2"]').getAttribute("aria-pressed"), "true");
    assert.match(await page.locator("#planBody .dayhead").innerText(), /You picked/);
    // Shuffle keeps the picks (PLAN-12).
    await page.click('[data-act="w-shuffle"]');
    assert.equal((await data()).plan.nights[2].recipeId, chosen);
    // Not cooking one night, then plan it again with any dinner (PLAN-1).
    await showDay(4);
    await page.click('#planBody [data-act="w-skip"]');
    assert.equal((await data()).plan.nights[4].skip, true);
    await page.click('[data-act="plan-view"][data-v="week"]');
    assert.match(await page.locator("#planBody .wk-sum").innerText(), /6 dinners/);
    assert.match(await page.locator("#planBody .wday >> nth=4").innerText(), /Not cooking/);
    await showDay(4);
    await page.click('#planBody [data-act="w-unskip"]');
    await page.click('#swapDlg [data-act="pick-any"]');
    await page.fill('#swapBody input[type="search"]', "salmon");
    assert.match(await page.locator("#pickAnyList").innerText(), /Contains fish/);
    await page.fill('#swapBody input[type="search"]', "pot roast");
    await page.click('#pickAnyList [data-id="potRoast"]');
    d = await data();
    assert.equal(d.plan.nights[4].recipeId, "potRoast"); assert.equal(d.plan.nights[4].skip, false);
    // The dinner opens its recipe, and Back returns to the plan.
    await page.click('#planBody .card.meal .dish');
    assert.ok(await visible(page, "scr-recipe"));
    await page.click("#scr-recipe [data-back]");
    await page.waitForFunction(() => !document.getElementById("scr-plan").hidden);
    // Confirm the week; it stays after a reload.
    await page.click('[data-act="w-confirm"]');
    assert.equal((await data()).plan.confirmed, true);
    await page.reload();
    assert.match(await page.locator("#planBody").innerText(), /Week confirmed/);
    // Start over, then choose dinners first and let the app fill the rest.
    await page.click('[data-act="w-restart"]'); await page.click("#confirmYes");
    await page.locator('[data-act="plan-build"]').click();
    await page.locator('#planBody [data-change="b-cook"] >> nth=0').uncheck();
    await page.click('#planBody .night >> nth=1 >> [data-act="pick-dinner"]');
    await page.fill('#swapBody input[type="search"]', "shakshuka");
    await page.click('#pickAnyList [data-id="shakshuka"]');
    assert.match(await page.locator("#planBody .night >> nth=1").innerText(), /Shakshuka/i);
    await page.click('[data-act="plan-fill"]');
    d = await data();
    assert.equal(d.plan.built, true);
    assert.equal(d.plan.nights[0].skip, true);
    assert.equal(d.plan.nights[1].recipeId, "shakshuka");
    assert.ok(d.plan.nights.slice(2).every(n => n.recipeId), "the rest is filled");
    assert.deepEqual(page.errors, []);
    await ctx.close();
  },

  // M4: the shopping list (SHOP-1 to SHOP-9, PAN-7).
  async shop() {
    const { ctx, page } = await newPage();
    await page.addInitScript(() => { delete Navigator.prototype.share; navigator.clipboard.writeText = async t => { window.__copied = t; }; });
    await setUp(page, { settings: { setupDone: true, shopDay: 6 },
      pantry: [{ foodId: "rice", status: "have", staple: true }, { foodId: "onion", status: "have", staple: false }, { foodId: "garlic", status: "have", staple: false },
        { foodId: "soySauce", status: "low", staple: true }, { foodId: "wholeMilk", status: "out", staple: true }] });
    await page.goto(BASE + "#shop");
    const data = () => page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")));
    assert.match(await page.locator("#shopBody").innerText(), /Nothing to buy yet/);
    // Confirming the week builds the list (SHOP-1).
    await page.click('#shopBody [data-go="plan"]');
    await page.click('[data-act="plan-go"]'); await page.click('[data-act="w-confirm"]');
    await page.click('#planBody [data-go="shop"]');
    assert.ok(await visible(page, "scr-shop"));
    let d = await data();
    assert.ok(d.list.items.length >= 15, `${d.list.items.length} items`);
    assert.ok(!d.list.items.some(i => i.foodId === "rice" || i.foodId === "onion"), "Have foods aren't on the list");
    const toBuy = +(await page.locator("#shopBody .hero .big b >> nth=0").innerText());
    assert.equal(toBuy, d.list.items.length);
    // Aisles in shop order (SHOP-4); staples labelled (SHOP-2).
    const heads = await page.locator("#shopBody .group > h2").allTextContents();
    const aisles = heads.map(h => h.replace(/\s*\d+( of \d+)?$/, "")).filter(h => h !== "Check at home");
    const ORDER = ["Produce", "Meat & Seafood", "Dairy & Eggs", "Bakery", "Dry Goods", "Canned & Jarred", "Frozen", "Spices", "Other"];
    assert.deepEqual(aisles, ORDER.filter(a => aisles.includes(a)));
    assert.match(await page.locator('#shopBody .check[data-id="wholeMilk"]').innerText(), /Staple/);
    // Check at home (SHOP-3): onion and garlic are in several dinners; Need it moves one onto the list.
    const home = page.locator("#shopBody .group:has(h2:text-is('Check at home'))");
    if (await home.count()) {
      const first = await home.locator('[data-act="need"]').first().getAttribute("data-id");
      await home.locator('[data-act="need"]').first().click();
      assert.ok(await page.locator(`#shopBody .check[data-id="${first}"]`).isVisible(), "moved onto the list");
    }
    // Check off (SHOP-5, PAN-7): drops to the bottom of its aisle and sets the pantry to Have.
    const firstRow = page.locator("#shopBody .group:not(:has(h2:text-is('Check at home'))) .check").first();
    const id = await firstRow.getAttribute("data-id");
    await firstRow.click();
    const row = page.locator(`#shopBody .check[data-id="${id}"]`);
    assert.equal(await row.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#shopBody .group:not(:has(h2:text-is('Check at home'))) >> nth=0 >> .check >> nth=-1").getAttribute("data-id"), id);
    d = await data();
    assert.equal(d.pantry.find(i => i.foodId === id).status, "have");
    await row.click();
    assert.ok(!(await data()).pantry.some(i => i.foodId === id), "unchecking takes a new food off the pantry again");
    await row.click();
    // An extra item of your own (SHOP-6): a new food, moved out of Other (SHOP-4), made a staple.
    await page.click('[data-act="list-add"]');
    assert.equal(await page.locator("#addTitle").innerText(), "Add to list");
    await page.fill("#addInput", "Diapers");
    await page.click('[data-act="add-new"]'); await page.click('[data-act="new-save"]');
    await page.click('[data-act="add-close"]');
    const dia = await (await data()).customFoods.find(f => f.name === "Diapers").id;
    assert.match(await page.locator("#shopBody .group:has(h2:has-text('Other'))").innerText(), /Diapers\s*Added by you/);
    await page.click(`#shopBody [data-act="line-open"][data-id="${dia}"]`);
    await page.selectOption('#lineBody [data-change="line-aisle"]', "dry");
    await page.check('#lineBody [data-change="line-staple"]');
    await page.click('[data-act="line-close"]');
    assert.match(await page.locator("#shopBody .group:has(h2:has-text('Dry Goods'))").innerText(), /Diapers/);
    d = await data();
    assert.equal(d.customFoods.find(f => f.id === dia).aisle, "dry");
    assert.equal(d.pantry.find(i => i.foodId === dia).staple, true);
    // Share as text (SHOP-8).
    await page.click('[data-act="list-share"]'); await page.click('[data-act="share-text"]');
    const text = await page.evaluate(() => window.__copied);
    assert.match(text, /^Shopping list for \w{3} \w{3} \d+\n\nPRODUCE\n- /);
    assert.ok(!text.includes(await page.evaluate(i => MP.FOOD_LIST.find(f => f.id === i).name, id) + " ("), "checked items aren't sent");
    // Change the plan: the list says so; Refresh keeps checked and hand-added items (SHOP-9).
    await page.click('[data-tab="plan"]');
    await page.click('[data-act="plan-view"][data-v="day"]'); await page.click('[data-act="plan-pick-day"][data-i="3"]');
    await page.click('#planBody [data-act="swap"]');
    await page.locator('#swapBody [data-act="swap-to"]').first().click();
    await page.click('[data-tab="shop"]');
    assert.match(await page.locator("#shopBody").innerText(), /Your plan changed/);
    await page.click('[data-act="list-refresh"]');
    assert.doesNotMatch(await page.locator("#shopBody").innerText(), /Your plan changed/);
    assert.equal(await page.locator(`#shopBody .check[data-id="${id}"]`).getAttribute("aria-pressed"), "true");
    assert.ok(await page.locator(`#shopBody .check[data-id="${dia}"]`).isVisible());
    // Done shopping with things left (SHOP-7): it lists them and offers swaps.
    await page.click('[data-act="list-done"]');
    assert.equal(await page.locator("#lineTitle").innerText(), "Not bought yet");
    assert.ok((await page.locator('#lineBody [data-act="done-swap"]').count()) >= 1);
    await page.locator('#lineBody [data-act="done-swap"]').first().click();
    assert.ok(await visible(page, "scr-plan"));
    assert.ok(await page.locator("#swapDlg").evaluate(dl => dl.open), "the swap sheet opens");
    await page.click('#swapDlg [data-act="sheet-close"]');
    await page.click('[data-tab="shop"]');
    assert.match(await page.locator("#shopBody .hero").innerText(), /Shopping done/);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  },

  // SHOP-8: a link carries the list to another phone, which can check it off.
  async share() {
    const a = await newPage();
    await a.page.addInitScript(() => { delete Navigator.prototype.share; navigator.clipboard.writeText = async t => { window.__copied = t; }; });
    await setUp(a.page, { settings: { setupDone: true } });
    await a.page.goto(BASE);
    await a.page.click('[data-act="plan-go"]'); await a.page.click('[data-act="w-confirm"]');
    await a.page.click('[data-tab="shop"]');
    await a.page.locator("#shopBody .check").first().click();
    const count = await a.page.locator("#shopBody .check[aria-pressed=false]").count();
    await a.page.click('[data-act="list-share"]'); await a.page.click('[data-act="share-link"]');
    const url = await a.page.evaluate(() => window.__copied);
    assert.ok(url.startsWith(BASE.replace(/\/$/, "") + "/#list="), url.slice(0, 60));
    assert.ok(url.length < 4000, `${url.length} characters`);
    await a.ctx.close();
    // A phone that has never used the app opens the list straight away, with no setup and no tabs.
    const b = await newPage();
    await b.page.goto(url);
    assert.ok(await visible(b.page, "scr-shared"));
    assert.ok(!(await visible(b.page, "tabbar")));
    assert.ok(b.page.url().endsWith("#shared"), "the long link is tidied away");
    assert.match(await b.page.locator("#sharedSub").innerText(), /^Shopping list for/);
    assert.equal(await b.page.locator("#sharedBody .check").count(), count, "only what's left to buy");
    await b.page.locator("#sharedBody .check").nth(1).click();
    await b.page.reload();
    assert.ok(await visible(b.page, "scr-shared"));
    assert.equal(await b.page.locator("#sharedBody .check").nth(1).getAttribute("aria-pressed"), "true", "checks stay on this phone");
    const dd = await b.page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")));
    assert.deepEqual(dd.pantry, [], "the shared copy doesn't touch the pantry");
    // Setting up afterwards still works, and the list stays reachable from Shop.
    await b.page.click('[data-act="s-setup"]');
    assert.ok(await visible(b.page, "scr-setup"));
    // A damaged link gives a plain message.
    await b.page.goto(BASE + "#list=abc");
    await b.page.locator("#noticeBanner").waitFor();
    assert.match(await b.page.locator("#noticeText").innerText(), /incomplete or damaged/);
    assert.deepEqual(b.page.errors, []);
    await b.ctx.close();
    // A set-up phone opens it over Shop; Back goes to the list.
    const c = await newPage();
    await setUp(c.page, { settings: { setupDone: true } });
    await c.page.goto(url);
    assert.ok(await visible(c.page, "scr-shared"));
    assert.ok(await visible(c.page, "tabbar"));
    await c.page.click("#sharedBack");
    await c.page.waitForFunction(() => !document.getElementById("scr-shop").hidden);
    assert.ok(await c.page.locator('#shopBody [data-go="shared"]').isVisible());
    assert.deepEqual(c.page.errors, []);
    await c.ctx.close();
  },

  // M5: through the week (PLAN-14, PLAN-15, PAN-8, APP-4 reminder), on Wednesday 16 Dec 2026.
  async week() {
    const NOW = new Date("2026-12-16T17:30:00");
    const nights = ["turkeyChili", null, "turkeyBolognese", "friedRice", "shakshuka", "enchiladaBake", "chickenStirFry"]
      .map((recipeId, i) => ({ date: `2026-12-${12 + i}`, skip: !recipeId, recipeId, picked: false, side: i === 5 ? "frozenGreenBeans" : null }));
    const seed = { schema: 3, createdAt: NOW.getTime() - 20 * 864e5, settings: { setupDone: true, children: [{ age: 2 }], shopDay: 6 },
      pantry: [{ foodId: "rice", status: "have", staple: true }, { foodId: "egg", status: "have", staple: false },
        { foodId: "chickenBreast", status: "have", staple: false, spot: "freezer" }],
      plan: { start: "2026-12-12", seed: 1, notes: [], confirmed: true, built: true, nights } };
    const open = async (opts = {}) => {
      const x = await newPage(opts);
      await x.page.clock.setFixedTime(NOW);
      await setUp(x.page, seed);
      await x.page.goto(BASE);
      return x;
    };
    const { ctx, page } = await open();
    const data = () => page.evaluate(() => JSON.parse(localStorage.getItem("meal-planner-data")));
    const body = () => page.locator("#planBody").innerText();
    // Opens on today in the Day view, with tonight's dinner (PLAN-14).
    assert.equal(await page.locator('[data-act="plan-pick-day"][data-i="4"]').getAttribute("aria-pressed"), "true");
    assert.match(await page.locator("#planBody .dayhead").innerText(), /Wednesday[\s\S]*Today/);
    const hero = page.locator("#planBody .hero").first();
    assert.match(await hero.innerText(), /TONIGHT'S DINNER[\s\S]*Mild shakshuka with feta & pita/i);
    assert.ok(await hero.locator('[data-go="recipe"][data-param="shakshuka"]').first().isVisible());
    // Thaw tonight for tomorrow's enchiladas (PLAN-15).
    assert.match(await body(), /Thaw tonight: chicken breasts for tomorrow's chicken & bean enchilada bake/i);
    // Last night's check-in (PAN-8): update eggs, then Done.
    const card = page.locator("#planBody .card:has-text('last night')");
    assert.match(await card.innerText(), /Veggie fried rice with egg last night/);
    assert.deepEqual(await card.locator(".ci-row b").allTextContents(), ["Long-grain white rice", "Eggs"]);
    await card.locator('[data-act="ci-status"][data-id="egg"][data-v="low"]').click();
    assert.equal((await data()).pantry.find(i => i.foodId === "egg").status, "low");
    await page.click('[data-act="ci-done"]');
    assert.equal(await page.locator("#planBody .card:has-text('last night')").count(), 0);
    assert.deepEqual((await data()).plan.seen, ["2026-12-15"]);
    // Nights already past can't be swapped or moved.
    for (const i of [0, 1, 3]) {
      await page.click(`[data-act="plan-pick-day"][data-i="${i}"]`);
      assert.equal(await page.locator("#planBody .dayhead .chip").innerText(), "Past");
      assert.equal(await page.locator("#planBody .card.meal [data-act]").count(), 0, `day ${i} has no buttons`);
    }
    await page.click('[data-act="plan-pick-day"][data-i="4"]');
    // Move tonight's dinner to Friday: only tonight onwards is offered.
    await hero.locator('[data-act="move"]').click();
    const opts = await page.locator('#swapBody [data-act="move-to"]').allTextContents();
    assert.equal(opts.length, 2, opts.join(" | "));
    assert.match(opts[1], /Friday[\s\S]*Swaps with Honey-garlic chicken/);
    await page.locator('#swapBody [data-act="move-to"]').nth(1).click();
    let d = await data();
    assert.equal(d.plan.nights[4].recipeId, "chickenStirFry"); assert.equal(d.plan.nights[6].recipeId, "shakshuka");
    assert.match(await page.locator("#planBody .hero").first().innerText(), /Honey-garlic chicken/);
    // Shuffle keeps the dinners already eaten.
    await page.click('[data-act="w-shuffle"]');
    d = await data();
    assert.deepEqual(d.plan.nights.slice(0, 4).map(n => n.recipeId), ["turkeyChili", null, "turkeyBolognese", "friedRice"]);
    // Not cooking tonight: the food stays in the pantry.
    const before = JSON.stringify((await data()).pantry);
    await page.locator("#planBody .hero").first().locator('[data-act="w-skip"]').click();
    assert.match(await page.locator("#planBody .hero").first().innerText(), /Not cooking tonight/);
    assert.equal(JSON.stringify((await data()).pantry), before);
    // The Week view marks today and shows each night's meals, with the next day's leftover lunch.
    await page.click('[data-act="plan-view"][data-v="week"]');
    assert.match(await page.locator("#planBody .wday.today").innerText(), /WED\s*16\s*Today[\s\S]*Lunch\s*Leftover veggie fried rice[\s\S]*Not cooking/i);
    assert.match(await page.locator("#planBody .wday >> nth=6").innerText(), /Mild shakshuka[\s\S]*You picked/);
    await page.locator('#planBody .wday >> nth=0 >> [data-act="plan-open"]').click();
    assert.equal(await page.locator("#planBody .wmore [data-act]").count(), 0, "a past night opens with no buttons");
    await page.locator('#planBody .wday >> nth=6 >> [data-act="plan-open"]').last().click();
    assert.equal(await page.locator("#planBody .wmore").count(), 1);
    assert.ok(await page.locator('#planBody .wmore [data-act="swap"]').isVisible());
    await page.click('[data-act="plan-view"][data-v="day"]');
    // Backup reminder after 14 days (APP-4): Export backup saves a file and the reminder goes.
    assert.match(await body(), /You haven't made a backup yet/);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="backup-now"]')]);
    assert.match(dl.suggestedFilename(), /^meal-planner-backup-2026-12-16\.json$/);
    assert.doesNotMatch(await body(), /backup yet/);
    assert.ok((await data()).lastBackupAt);
    assert.deepEqual(page.errors, []);
    await ctx.close();
    // How it looks, light and dark, with every button big enough to tap.
    fs.mkdirSync(OUT, { recursive: true });
    for (const scheme of ["light", "dark"]) for (const [w, h] of [[360, 740], [390, 844]]) {
      const x = await open({ colorScheme: scheme, viewport: { width: w, height: h } });
      await x.page.evaluate(() => document.fonts.ready);
      const m = await x.page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth,
        small: [...document.querySelectorAll("#scr-plan button")].filter(b => b.offsetParent).map(b => b.getBoundingClientRect()).filter(r => r.height < 44 || r.width < 44).length }));
      assert.ok(!m.overflow, `${scheme} ${w}x${h} week: sideways scroll`);
      assert.equal(m.small, 0, `${scheme} ${w}x${h} week: a button smaller than 44 px`);
      await x.page.screenshot({ path: path.join(OUT, `week-${scheme}-${w}x${h}.png`), fullPage: true });
      await x.ctx.close();
    }
    // An allergy added after planning shows on tonight's card too (PLAN-9).
    {
      const x = await newPage();
      await x.page.clock.setFixedTime(NOW);
      await setUp(x.page, Object.assign({}, seed, { settings: Object.assign({}, seed.settings, { allergies: ["egg"] }) }));
      await x.page.goto(BASE);
      assert.match(await x.page.locator("#planBody .hero").first().innerText(), /Contains egg[\s\S]*settings changed after this was planned/i);
      await x.ctx.close();
    }
    // Not now puts the reminder off for a few days.
    const b = await open();
    await b.page.click('[data-act="backup-later"]');
    assert.doesNotMatch(await b.page.locator("#planBody").innerText(), /backup yet/);
    await b.page.reload();
    assert.doesNotMatch(await b.page.locator("#planBody").innerText(), /backup yet/);
    assert.deepEqual(b.page.errors, []);
    await b.ctx.close();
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
    // Data from a newer version of the app: a message, and nothing is overwritten.
    const n = await newPage();
    const raw = JSON.stringify({ schema: 99, settings: { setupDone: true }, pantry: [{ foodId: "rice", status: "have" }] });
    await n.page.addInitScript(r => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("meal-planner-data", r); } }, raw);
    await n.page.goto(BASE);
    await n.page.locator("#noticeBanner").waitFor();
    assert.match(await n.page.locator("#noticeText").innerText(), /newer version of the app/);
    await n.page.click('[data-act="setup-next"]').catch(() => {});
    assert.equal(await n.page.evaluate(() => localStorage.getItem("meal-planner-data")), raw);
    await n.ctx.close();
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
