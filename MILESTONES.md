# Meal Planner v1: milestone plan

Built from two sources, both owned by Kane:

- **Requirements:** "Meal Planner v1 Requirements" (Claude Doc, 6 Dec 2026), 57 numbered
  requirements: PAN-1–9, REC-1–10, PLAN-1–15, SHOP-1–9, SET-1–6, APP-1–8.
- **Design:** "Meal Planner Theme Kit", design v1.3 (baby blue). Colours, type, radii, shadows,
  icons and the app icon come from it unchanged.

The plan has six milestones, M0 to M5. Each one ends with a phone-installable app that does
something useful, passing tests, and a version bump. Nothing past v1 (the doc's "Later backlog")
is planned here.

## Stack: the Trail at Home approach

Same shape as `kccarrol/trail-at-home`, so both apps work the same way:

- **No build step, no runtime dependencies.** Plain JavaScript, HTML and CSS, served as-is by
  GitHub Pages. No frameworks, no bundler, no npm packages in the app.
- **Small UMD modules** for all logic (foods, pantry, recipes, planner, shopping list, share,
  store). In the browser they attach to `window.MP`; in Node they load with `require()` for tests.
  They stay free of DOM access. `app.js` holds the screens, in sections marked
  `/* ========== Name ========== */`.
- **Tests:** `node run-tests.js` for unit tests (Node 18+, no installs) and
  `node tests/browser/run-browser-tests.js` for Playwright browser suites. (Trail at Home drives
  Playwright from Python; here it runs from Node, which needs no extra installs alongside it.)
- **Offline:** `sw.js` caches the app shell (network first, saved copy offline). Fonts (Inter,
  Space Grotesk) are bundled as `.woff2` files in `fonts/` so the app works offline from the
  first launch, as the theme kit asks.
- **Version in three places**, which must match: `sw.js` cache name, `<meta name="app-version">`
  in `index.html`, `APP_VERSION` in `app.js`. There is a start-up guard with a Repair button,
  as in Trail at Home.
- **Storage:** one versioned JSON record in `localStorage` (the data is small: about 300 foods,
  fewer than 100 recipes, one plan, one list). Schema changes go through numbered migrations.
  The app asks for persistent storage (`navigator.storage.persist()`) so the phone keeps the data.
- **Light and dark** themes that follow the phone setting, from the theme kit's tokens.

## Milestones at a glance

| Milestone | What the family can do at the end | Requirements |
|---|---|---|
| M0 Foundation | Install the app, see the themed tabs, back up and restore | APP-1, APP-2, APP-3, APP-4 (export and restore), APP-6, APP-7, REC-10 |
| M1 Setup and pantry | Finish 3-step setup, keep a Have / Low / Out pantry | SET-1–6, PAN-1–6, PAN-9, REC-9 |
| M2 Recipes | Browse the starter dinners, add their own, rate them | REC-1–8 |
| M3 Planner | Tap "Plan my week" and get a balanced, overlapping week | PLAN-1–13, APP-5, APP-8 (planner) |
| M4 Shopping list | Shop from an aisle-sorted list, check off, share it | SHOP-1–9, PAN-7, APP-8 (list merge) |
| M5 Through the week | Today's dinner, thaw reminders, pantry check-ins, backup reminder | PLAN-14, PLAN-15, PAN-8, APP-4 (reminder) |

M3 depends on M1 and M2. M4 depends on M3. M5 depends on M3 and M4. M1 and M2 can be built in
either order after M0.

## M0 Foundation (built, version 1)

**Goal:** an installable, offline app shell with the design system, storage, backup and the
food list in place, so every later milestone only adds features.

**Requirements**

- APP-1 Phone-first layout: 20 px screen padding, 44 px tap targets, floating bottom nav with
  4 tabs (Plan, Shop, Pantry, Recipes) and a Settings button in the header.
- APP-2 Installable on iPhone (Safari) and Android (Chrome): `manifest.webmanifest`, PNG icons
  (192, 512, maskable 512, 180 apple-touch) rendered once from the theme kit's app icon SVG,
  iOS meta tags.
- APP-3 All data on the phone, no account, no server, works offline.
- APP-4 (first half) Export a backup file and restore from one. The 14-day reminder comes in M5.
- APP-6 Plain, everyday wording. A short copy guide goes in `CLAUDE.md`.
- APP-7 An "About" note in Settings: check product labels for allergens; not medical advice.
- REC-10 The built-in food list: about 300 foods in `foods.js` (seeded from the old app's
  295-food catalog, see below), each with name, storage spot
  (Fresh, Freezer, Pantry, Spices), shopping aisle (the 9 aisles in SHOP-4), allergens (milk,
  egg, fish, shellfish, peanut, tree nut, wheat, soy, sesame), a perishable flag and an under-4
  choking-hazard flag. Includes name search for autocomplete (used by PAN-6).

**Files:** `index.html`, `app.js`, `foods.js`, `store.js`, `sw.js`, `manifest.webmanifest`,
`icons/`, `fonts/`, `run-tests.js`, `tests/browser/`, `CLAUDE.md`, `README.md`.

**Tests:** food list integrity (unique names, every food has a valid spot, aisle and allergen
codes); store save, load, migrate and backup round trip; browser suites `startup`, `offline`,
`tabs`, `layout` (nav and content fit on 360×740, 390×844, 412×915, light and dark), `backup`
and `damaged`.

**Done when** the app installs on both phones, opens offline, shows the tab bar with empty
screens, and a backup file restores to identical data.

## M1 Setup and pantry (built, version 2)

**Goal:** first-time setup in about 3 minutes, and a pantry the family keeps up to date with
one tap per item.

**Requirements**

- SET-1 Household: adults, children, each child's age. Defaults to 2 adults and one 2-year-old.
  No allergy rules by default.
- SET-2 Allergies and diets as hard rules. Nut-free means peanut and tree nut.
- SET-3 Foods to avoid, picked from the food list.
- SET-4 Shopping day, which sets the start of the plan week.
- SET-5 Weeknight hands-on limit, default 45 minutes.
- SET-6 Setup in 3 steps: household, allergies and avoided foods, tap-to-select pantry. Until M3
  ships, it ends on the Pantry screen; from M3 it ends on "Plan my week".
- PAN-1 Add, rename, remove items; name, storage spot and status; names from the food list.
- PAN-2 Grouped by storage spot: Fresh, Freezer, Pantry, Spices.
- PAN-3 Have / Low / Out, one tap per item.
- PAN-4 Staple flag.
- PAN-5 "Running low" view of every Low or Out item.
- PAN-6 Name suggestions from the pantry and food list as you type.
- PAN-9 Tap-to-select list of common foods at setup.
- REC-9 (custom foods) When a food not on the list is added, ask once which household allergens
  it contains. Shared by pantry items and recipe ingredients.

**Files:** `pantry.js` (pure pantry operations), additions to `app.js`, `store.js`.

**Tests:** pantry add, rename, remove, status cycle, staple flag, Running low filter, custom-food
allergen record; browser suite `setup` (all 3 steps in a fresh profile) and `pantry`.

**As built:** SET-2 also offers a Vegetarian diet (no meat, poultry or fish, including broths and
fish sauce). Only foods the family added can be renamed; built-in foods keep one name
everywhere, as PAN-1 asks. Settings has Household, Allergies and diets, Foods to avoid, and
Shopping and cooking (shopping day, weeknight time).

## M2 Recipes (built, version 3)

**Goal:** a starter set of dinners and the tools to add and rate the family's own.

**Requirements**

- REC-1 Starter set of about 20–25 quick, budget-friendly dinners that share ingredients
  (`starterRecipes.js`): the 27 dinners imported from the old app (see below).
- REC-2 Add, edit, delete own recipes. Starter recipes can be edited too (edits save as the
  family's copy).
- REC-3 Name, ingredients (food + amount as written), short steps, hands-on minutes. Amounts are
  shown, never calculated.
- REC-4 Written for about 4 servings. No scaling.
- REC-5 Protein, starch and vegetable named on each recipe; vegetable may be blank.
- REC-6 "Good for leftovers" flag.
- REC-7 Toddler prep notes.
- REC-8 Ratings: Favorite, OK, Don't plan.

**Files:** `recipes.js` (validation, allergen and choking checks per recipe against settings),
`starterRecipes.js`, additions to `app.js`.

**Tests:** every starter recipe uses only foods on the food list and has a protein and starch;
allergen detection against household settings; choking-hazard detection; browser suite
`recipes` (add, edit, rate, delete).

**As built:** the 27 dinners serve 4 to 8 as the old app wrote them (most make 6, which leaves
leftovers); amounts are shown as written, never scaled. "Orzo" was added to the food list (the
old orzo recipe pointed at elbow macaroni). One starter, the enchilada bake, has no vegetable,
so the planner will add a side (PLAN-10). Starter recipes can't be deleted; mark them Don't
plan instead.

## M3 Planner (built, version 4)

**Goal:** "Plan my week" builds a safe, balanced week with as few new foods to buy as possible,
in under 2 seconds.

**Requirements**

- PLAN-1 Picked dinners are kept; a pick that breaks a safety rule is explained in plain words.
- PLAN-2 Overlap ranking: foods marked Have (perishable first), then foods other dinners already
  need, then a shared main protein.
- PLAN-3 Perishable dinners early in the week, pantry and freezer dinners later.
- PLAN-4 No repeat recipe; a main protein at most 3 times.
- PLAN-5 One-line reason per dinner.
- PLAN-6 Swap offers 3–5 ranked alternatives; a swapped-in dinner counts as picked.
- PLAN-7 Leftover dinners show "Cook double" and mark the next day's adult lunch. (The ×2 on
  the list is built in M4.)
- PLAN-8 Weeknights (Mon–Fri) at or under the hands-on limit.
- PLAN-9 Allergies and avoided foods are hard rules; choking hazards show prep notes or the
  recipe is left out.
- PLAN-10 A dinner with no vegetable gets a simple side, preferring vegetables on hand or
  already on the list.
- PLAN-11 Too few recipes: fill what fits and name the rule that blocked the rest.
- PLAN-12 One tap with no picks gives a full plan.
- PLAN-13 "N foods to buy", updated on every swap.
- APP-5 Plan ready in under 2 seconds.
- APP-8 (planner) Automated tests.

Flow from the doc: choose nights and skips, pick 0–7 dinners, fill, swap or reshuffle, confirm.

**Design of `planner.js`:** a pure function `planWeek({ recipes, pantry, foods, settings,
nights, picks, seed })` returns the week plus reasons and any blocked-rule notes. Hard rules
filter first (PLAN-9, PLAN-8, PLAN-4, Don't plan); then a greedy fill scores each candidate by
new foods added, with PLAN-2's order as tie-breakers and Favorites weighted up (REC-8). Then
dinners are ordered by perishability (PLAN-3), keeping picks on their chosen nights. A seeded
random tie-break gives variety on reshuffle, and tests stay repeatable.

**Tests:** each PLAN rule gets at least one unit test, plus property checks over many random
pantries (no allergen ever planned, no repeats, protein cap held, picks unchanged) and a timing
test of 100 recipes and 300 foods in well under 2 s; browser suite `plan`.

**As built:**
- The week runs from the shopping day (Settings) for 7 nights. "Plan my week" fills it in one
  tap; "Choose dinners first" lets the family turn nights off and pick dinners, then "Fill the
  rest". After that: Swap (5 ranked choices with "N more foods to buy", or "Pick any dinner"
  with a search), Not cooking, Shuffle the rest (picks stay), Start over and Confirm week.
- PLAN-7 (decided 6 Dec 2026): only dinners that make fewer than 6 servings say "Cook double"
  (and get ×2 on the list in M4); dinners that make 6 or more say "Makes leftovers". Either way
  the next day shows "Lunch: leftover …".
- "Pick any dinner" lists every recipe, including ones that break a rule, with the reason in
  orange (PLAN-1). The automatic fill never chooses them.
- Reasons leave out basics (onion, garlic, oil, salt, pepper, sugar, flour, baking soda and
  powder, cornstarch) and spices, so they name foods that matter for the shop.
- A plan is kept until its last night has passed; then the Plan tab offers a new week.
- Confirm week saves the week; the shopping list from it arrives in M4.
- Setup now ends on the Plan tab (SET-6).

## M4 Shopping list (built, version 5)

**Goal:** one aisle-sorted list for one weekly trip, easy to check off one-handed and share.

**Requirements**

- SHOP-1 Every food not marked Have, merged across dinners with each dinner's amount
  ("Ground beef — 1 lb Tue, 1 lb Fri"), with ×2 on leftover dinners (PLAN-7).
- SHOP-2 Staples marked Low or Out, labelled "Staple".
- SHOP-3 "Check at home" group: Have foods used in 2+ dinners or perishable; "Need it" moves
  them onto the list.
- SHOP-4 Grouped by the 9 aisles; custom foods start in Other and can be moved once.
- SHOP-5 Large tap targets; a checked item drops to the bottom of its group and sets the pantry
  item to Have.
- SHOP-6 Extra items by hand, optionally staples.
- SHOP-7 "Done shopping" lists unchecked items and offers to swap the dinners that needed them.
- SHOP-8 Share as plain text, or as a link carrying the list in the URL (`#list=` plus compact,
  base64url-encoded JSON), which opens a checkable copy that stays on that phone.
- SHOP-9 "Refresh" rebuilds the list, keeping checked and hand-added items.
- PAN-7 Checking off sets the pantry item to Have, and adds it if new.
- APP-8 (list merge) Automated tests.

**Files:** `shopping.js` (build, merge, refresh, text export), `share.js` (encode and decode the
link), additions to `app.js`.

**Tests:** merge across dinners, ×2 leftovers, staples, Check at home rules, aisle grouping,
refresh keeping checks and hand-added items, share link round trip and length on a full week's
list; browser suites `shop` and `share` (the link opens a working copy in a fresh profile).

**As built:**
- Confirming the week builds the list. Each food is one line with every dinner's amount and day
  ("1 lb Sat, 1 lb Mon"; ×2 on a dinner cooked double; "side Thu" for a side).
- If the plan changes after that, the Shop tab says so and offers Refresh. Refresh keeps what's
  checked, what was added by hand and what was moved from Check at home.
- Checking off sets the pantry to Have (adding new foods); unchecking puts the pantry back as it
  was. The screen doesn't jump when a checked item drops to the bottom of its aisle.
- Each line's ⋯ button shows which dinners need it, makes it a staple, and for foods the family
  added, moves it to another aisle. Hand-added items can be removed there.
- Done shopping lists anything unchecked and offers "Swap Wednesday's dinner" for each dinner
  that needed it, or Finish anyway.
- Share: "Send as text" or "Send as a link", through the phone's share menu, or copied when there
  isn't one. Only what's still to buy is shared. A full week's link from an empty pantry is about 2,000 characters.
- A shared link opens on any phone, even one that never set up the app, with no tabs. Its checks
  are kept on that phone (saved data schema 2 adds `shared`) and never touch the pantry. A
  damaged link shows a plain message.
- A new week's list carries over hand-added items that weren't bought.

## M5 Through the week (built, version 6)

**Goal:** the app helps on each day of the week, not only on shopping day.

**Requirements**

- PLAN-14 The Plan screen opens on today's dinner, with its recipe and toddler notes; move a
  dinner to another night or mark it skipped (its foods stay Have).
- PLAN-15 "Thaw tonight" the day before a dinner that uses a frozen protein.
- PAN-8 The day after a dinner, a dismissible card with Have / Low / Out toggles for its pantry
  ingredients.
- APP-4 (second half) Backup reminder after 14 days without one.

**Tests:** date logic with a fake clock (week start from shopping day, thaw day, the
day-after card, 14-day reminder); browser suite `week`.

**As built:**
- During the plan's week, the Plan tab opens with a "Tonight" card: the dinner (tap for the
  recipe), time, Cook double or Makes leftovers, the side, toddler notes, and Open recipe, Move,
  Not cooking. Nights already past show just their dinner and can't be changed.
- Move lists tonight and the nights after it; the two nights' dinners change places and both
  count as picked, so a shuffle leaves them. Shuffle the rest also keeps the nights already past.
- Not cooking leaves the pantry as it is, so anything bought for that dinner stays Have.
- Thaw tonight (PLAN-15) shows the evening before a dinner whose meat or fish the pantry keeps in
  the Freezer (set in the pantry item's "Kept in").
- The day after a dinner, a card asks about its ingredients that are in the pantry (not spices)
  with Have / Low / Out; Done hides it for good (saved in the plan as `seen`).
- Backup reminder (APP-4): on the Plan tab when there's been no backup for 14 days (counted from
  setup if there's never been one). "Export backup" saves the file; "Not now" hides it for 3 days.
  Saved data schema 3 adds `backupSnoozeUntil`.
- Fixed: the white button on the blue summary card was unreadable in the dark theme.

**Review pass (version 7, 7 Dec 2026)**, before real use. Fixed:
- Tonight's card didn't show a dinner's safety warning (an allergy or food to avoid added after
  planning). It does now, and the warning says the settings changed rather than "You picked it".
- The simple side's toddler prep note (carrots, green beans, broccoli, cucumber) was never shown.
  It's on tonight's card now, and a side is never a food a child is too young for.
- An older copy of the app opening newer saved data would start empty and could write over it.
  Now it shows "update the app" and saves nothing until it has updated.
- Restoring the same backup file twice in a row did nothing the second time.
Checked with no problems found: allergy, diet and avoid rules on dinners, sides, swaps and the
list; dates across months, years and time zones; and about 1,500 random taps over six different
days of the week, with no errors.

**Then:** 4 weeks of real use, judged against the doc's success measures (plan and list in
under 5 minutes, fewer foods to buy, less fresh food thrown out, used in 3 of 4 weeks).

## Requirement coverage

All 57 requirements, each in one milestone (APP-4 and APP-8 are split across two).

| Area | M0 | M1 | M2 | M3 | M4 | M5 |
|---|---|---|---|---|---|---|
| Pantry |  | PAN-1–6, 9 |  |  | PAN-7 | PAN-8 |
| Recipes | REC-10 | REC-9 | REC-1–8 |  |  |  |
| Planning |  |  |  | PLAN-1–13 |  | PLAN-14, 15 |
| Shopping |  |  |  |  | SHOP-1–9 |  |
| Settings |  | SET-1–6 |  |  |  |  |
| App | APP-1, 2, 3, 4a, 6, 7 |  |  | APP-5, 8a | APP-8b | APP-4b |

## Decisions (answered 6 Dec 2026)

| Topic | Decision | Effect on the plan |
|---|---|---|
| Navigation | 4 tabs (Plan, Shop, Pantry, Recipes) plus a Settings button in the header | No Today tab. Plan opens on tonight's dinner (PLAN-14). The theme kit's Home icon is not used. |
| Hosting | Make `DaMealPlanner` public and serve `main` with GitHub Pages | Same as Trail at Home. The share link (SHOP-8) uses the Pages address. Kane changes the visibility in GitHub settings before M0 goes on a phone. |
| Starter recipes | Import from the old app (`kccarrol/meal-planner`) | See "Data carried over from the old app" below. |
| Default allergies and diets | None | Settings starts with no allergy rules. The family can add them at setup or later. |
| Cook double (PLAN-7) | Only dinners making fewer than 6 servings | Larger dinners say "Makes leftovers" instead of doubling to 12+ servings. |

## Data carried over from the old app

The old app (`kccarrol/meal-planner`, React and TypeScript, built around exact quantities)
has two data files worth keeping. Its code is not reused.

- **Food list (M0, REC-10).** `src/catalog/catalog.json` holds 295 foods from USDA FoodData
  Central (public domain), each with a name, aliases, an aisle, allergens, a young-child hazard
  rating and shelf life by storage place. A one-time script converts it to `foods.js`:
  - name and aliases kept (aliases help PAN-6 search);
  - aisle mapped to the 9 SHOP-4 aisles (`meat` → Meat & Seafood, `dairy` → Dairy & Eggs, and
    the old `pantry` aisle split into Dry Goods and Canned & Jarred by hand);
  - storage spot set from the aisle and shelf life (Fresh, Freezer, Pantry, Spices);
  - perishable = keeps under about 10 days in the fridge or on the counter;
  - choking flag = any young-child hazard other than "none";
  - nutrition, units, package sizes and prices dropped (no calorie maths or prices in v1).
- **Starter dinners (M2, REC-1).** `src/catalog/starter-library.json` holds 63 recipes, 27 of
  them dinners: about 4 servings, hands-on minutes from 15 to 35, ingredient lines as written,
  short steps, toddler notes on 17, a protein tag on all and a leftovers tag on 22. The 27
  dinners become the starter set (slightly over the doc's 20–25, all inside the 45-minute
  limit). The import adds what v1 needs and the old data lacks: a named starch and vegetable on
  each dinner (REC-5), set by hand and checked by a test. Breakfasts, lunches, snacks and
  smoothies are left out (v1 plans dinners only).
  The dinners use 98 distinct foods, all on the food list, so they match by id.
