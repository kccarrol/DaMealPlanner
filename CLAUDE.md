# Meal Planner

A phone web app (installable PWA) that plans a week of family dinners that share ingredients and
use what's already at home, then builds one shopping list for one weekly trip. The household is
2 adults and a 2-year-old who eats the family dinner. The owner is not a developer: explain
changes in plain language.

- **Requirements:** "Meal Planner v1 Requirements" (Claude Doc). Requirement ids (PAN-, REC-,
  PLAN-, SHOP-, SET-, APP-) are used in code comments and tests.
- **Design:** "Meal Planner Theme Kit", design v1.3 (baby blue).
- **Plan:** `MILESTONES.md` (M0 to M5) and the decisions made so far. M0 (foundation), M1 (setup
  and pantry), M2 (recipes), M3 (planner), M4 (shopping list) and
  M5 (through the week) are built: v1 is complete.

## Rules that matter most

1. **No build step, no runtime dependencies.** GitHub Pages serves these files exactly as they
   are. Plain JavaScript, no bundler, no npm packages in the app, no frameworks.
2. **Bump the version on every change to the app's files, in all three places, to the same number**
   (changes only to tests, tools or docs don't need it):
   - `sw.js`: `const CACHE = "meal-planner-vN"`
   - `index.html`: `<meta name="app-version" content="N">`
   - `app.js`: `const APP_VERSION = "N"`

   If they don't match, the app refuses to start and shows its Repair message. If `sw.js` isn't
   bumped, phones never fetch the update. A unit test checks they match.
3. **Never lose the family's data.** Everything lives in one JSON record in `localStorage`
   (`meal-planner-data`), described at the top of `store.js`. Changing its shape means bumping
   `SCHEMA` and adding a step to `MIGRATIONS`, so old phones and old backup files still load.
   Damaged data is set aside, never deleted. Data from a newer version is never overwritten:
   the store refuses to save until the app has updated.
4. **Safety first.** Allergies and avoided foods are hard rules everywhere. When goals conflict
   the order is: safety, balance (protein + starch + vegetable), overlap, preferences.
5. **Run the tests before every commit** (below). Add tests for new behaviour. Planner and
   shopping-list merge logic must be covered (APP-8).
6. **New script files** must be added to the `<script>` list in `index.html`, to `SHELL` in
   `sw.js`, and to the start-up check (`need`) near the top of `app.js`. A unit test checks this.
7. **Keep it simple.** About four screens; a feature is added only when real use shows a need.
   Items in the requirements' "Later backlog" are out of scope for v1.

## Tests

- Unit tests (Node 18+, no installs): `node run-tests.js`.
- Browser tests (Playwright, headless Chromium): `node tests/browser/run-browser-tests.js`, or
  name suites: `node tests/browser/run-browser-tests.js tabs offline`; `--list` lists them.
  Suites: startup, tabs, layout, offline, backup, setup, pantry, recipes, plan, shop, share, week, damaged. Layout screenshots (light and dark at
  360×740, 390×844, 412×915) go to `test-results/`, which git ignores. Needs the `playwright`
  npm package with its Chromium.

## Files

| File | What it does |
|---|---|
| `index.html` | All markup and CSS (one `<style>` block), the start-up guard script, the script list |
| `app.js` | Screens, navigation, first-time setup, settings editors, pantry screens and sheets, recipe list, page and editor, the Plan screen and its swap sheet, the shopping list, sharing and the shared-list page, backup and restore UI, app shell |
| `foodList.js` | The built-in food list (296 foods, REC-10). Generated once by `tools/convert-foods.py` |
| `foods.js` | Aisles, storage spots, allergens, food lookup and name search |
| `store.js` | Saved data: schema, migrations, load and save, backup files |
| `starterRecipes.js` | The 27 starter dinners (REC-1). Generated once by `tools/convert-recipes.py` from the old app, with protein, starch and vegetable set by hand |
| `recipes.js` | Recipe shape, starter/own merge, ratings, safety checks (allergens, foods to avoid, vegetarian, toddler hazards), validation |
| `planner.js` | The week planner (PLAN-1 to PLAN-13): week dates, fill, reshuffle, swap choices, skip, reasons, sides, cook double, foods to buy |
| `shopping.js` | The shopping list (SHOP-1 to SHOP-9, PAN-7): build and refresh from the plan, Check at home, check off, extras, Done shopping, plain text |
| `share.js` | Share links (SHOP-8): the list as base64url JSON after `#list=` |
| `week.js` | Through the week (PLAN-14, PLAN-15, PAN-8, APP-4 reminder): tonight, move a dinner, thaw tonight, last night's check-in, backup due. Dates are passed in, so tests can fake today |
| `pantry.js` | Pantry changes (status, staple, spot), grouping, Running low, custom foods, common foods for setup, household rules (allergies, nut-free, vegetarian, foods to avoid) |
| `sw.js` | Offline cache: network first (`cache: "no-cache"`), saved copy offline or after 3 s |
| `manifest.webmanifest`, `icons/` | Install details and icons. `node tools/make-icons.js` re-renders the PNGs from `icons/icon.svg` |
| `fonts/` | Inter and Space Grotesk (latin, variable), bundled so the app works offline. SIL OFL |
| `tools/` | One-off scripts, not part of the app |
| `run-tests.js`, `tests/browser/` | Tests (not loaded by the app) |

## How the code fits together

- Each helper file is a small UMD module: in the browser it adds to `window.MP`, in Node it's
  `require()`-able for the unit tests. Keep them free of DOM access.
- `app.js` is one wrapped script with sections marked `/* ========== Name ========== */`.
- **Pages:** plan, shop, pantry, recipes (the four tabs); settings, pick (Common foods), recipe,
  edit and shared (stacked pages); and setup. Each is `<section id="scr-NAME">`. Navigation is
  hash-based through `go(name, param)` and `showPage()`; a page can carry one value in the
  address (`#recipe/meatloaf`, `#edit/new`). Tabs replace each other in history; `OVER` pages
  stack on top of the current tab (`history.state.depth`), so Back and the back gesture return
  one step, and a tab tapped from a stacked page unwinds them all. Until
  `settings.setupDone`, every address shows the 3-step setup with no tabs, except a shared list
  (`#list=…` is read once, saved to `S.shared`, and the address becomes `#shared`). Each page's refresh
  is in `ENTER`.
- **Events:** one delegated listener each for clicks (`data-act` → `ACT[name]`), typing
  (`data-input` → `INPUT[name]`) and changes (`data-change`). Settings editors (household,
  allergies, foods to avoid, week) draw into any container and are shared by setup and Settings.
- **Food names:** built-in foods have one name everywhere (PAN-1); only foods the family added
  can be renamed. Custom foods start in the Other aisle and are asked once about the
  household's allergens (REC-9).
- **Recipes:** starter recipes live in `starterRecipes.js` and never change on the phone. Editing
  one saves the family's copy in `S.recipes` with the same id and `replaces` set, so ratings and
  plans keep pointing at it; "Go back to the original" removes the copy. The family's own
  recipes are in `S.recipes` with `own: true`. Ratings are in `S.ratings` (missing = OK).
- **Plan:** `S.plan` is the week (`start`, `nights: [{date, skip, recipeId, picked, side}]`,
  `notes`, `confirmed`, `built`). `built: false` while the family is choosing nights and dinners.
  A planned week shows two ways, switched at the top of the Plan tab: Week (one compact row per
  day; tapping a meal opens that day's details and buttons in place, `planOpen`) and Day (a 7-day strip, then that day's lunch and dinner with the
  Swap, Move and Not cooking buttons). The choice is kept in memory only (`planView`, `planDay`, `planOpen`);
  without one, the tab opens on today's Day during the week and on Week before it starts.
  All planning logic is in `planner.js` and takes one `ctx` (recipes, foods, pantry, settings,
  ratings); the same `seed` always gives the same week, so tests are repeatable.
- **Shopping list:** `S.list` (shape at the top of `shopping.js`) is built when the week is
  confirmed and kept until a new week is confirmed; `isStale` tells when the plan has changed.
- **Through the week:** the Plan tab compares the plan with `todayStr()`: a Tonight card, past
  nights locked, Thaw tonight, last night's check-in (`plan.seen`), and the backup reminder.
  Browser tests fake the date with Playwright's `page.clock.setFixedTime`.
- **State:** `S` in `app.js` is the saved record. Change it, then call `save()`.
- **Food list:** food ids are the old app's ids (camelCase), so its recipes match by id. Each
  food has a storage spot, an aisle, allergens, a perishable flag and a toddler hazard
  ("prepare" with a prep note, or "avoid" under `avoidAge`, default 4).

## Design

From the theme kit. Tokens are CSS custom properties at the top of the `<style>` block, with a
dark set under `prefers-color-scheme: dark`; use them rather than new hex values.

- Blue means yours, saved, done, or the main action. Orange means it needs attention soon (the
  only warning colour). Violet means good to know, no action. Grey chips are plain facts.
  Colour always comes with a text label.
- Space Grotesk 600–700 for headings and numbers (screen title 30 px, section 18 px). Inter for
  everything else (body 14–15 px, meta 12–13 px, uppercase labels 11–12 px).
- Radii: cards 20, summary card 24, inputs 16, buttons and chips pill, sheets 28, nav 26.
  4 px spacing grid, 20 px screen padding, tap targets at least 44 px (the layout suite checks).
- In the dark theme cards are lighter than the page and shadows are off.
- Keep text contrast at 4.5:1 or better.

UI copy (APP-6): plain everyday words, sentence case, active voice, says what will happen
("Export backup"). Errors say what went wrong and how to fix it. No technical terms.

## Deploying

The `main` branch is published by GitHub Pages (the repository must be public). After a change
is merged, open the app, wait a few seconds, close it fully and open it again. Always ship every
file together (the version check enforces this).
