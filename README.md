# Meal Planner

A small phone app that plans a week of family dinners that share ingredients and use what's
already at home, then builds one shopping list for the weekly shop. Everything stays on your
phone: no account, no server, and it works offline, including in the store.

**Status:** version 7, the whole of v1, reviewed. The app installs, works offline and keeps backups. First-time setup
(household, allergies, foods to avoid, what's in your kitchen) and the pantry (Have / Low / Out,
staples, Running low) work, and so do recipes: 27 starter dinners, your own recipes, ratings,
and safety notes for allergies and the toddler. "Plan my week" fills the week with dinners that
share ingredients and use what you have, with swaps, skipped nights and leftovers for lunch. Confirming
the week makes one shopping list sorted by aisle: check items off as they go in the cart (the
pantry updates), add extras, and share it as text or as a link someone else can check off. During
the week the Plan tab opens on tonight's dinner (with toddler notes), reminds you to thaw meat
the evening before, asks what's left after each dinner, and reminds you to back up every two
weeks. See `MILESTONES.md` for what was built and what comes next.

## Put it online for free (GitHub Pages)

1. Make the repository public: on GitHub, open the repository's Settings, then General, scroll
   to "Danger Zone" and choose "Change visibility" → Public. (GitHub Pages is free only for
   public repositories. Your meal data is never in the repository; it stays on your phone.)
2. In Settings, open Pages. Under "Build and deployment", set the source to "Deploy from a
   branch", pick `main` and `/ (root)`, and save.
3. After a minute or two, the app is at `https://kccarrol.github.io/DaMealPlanner/`.

## Install it on your phone

- **iPhone (Safari):** open the link, tap the Share button, then "Add to Home Screen".
- **Android (Chrome):** open the link, then open Chrome's ⋮ menu and choose "Install app" or
  "Add to Home screen".

Open it from your home screen. After the first load it works without internet.

## Updating the app

After a new version is published, open the app, wait a few seconds, close it fully and open it
again. A "new version is ready" banner with a Reload button may also appear.

## Backups

Your pantry, recipes and settings are saved only on the phone. Removing the app or clearing
the browser's site data deletes them. In Settings, "Export backup" saves a file to your
downloads; "Restore from a file" brings it back on any phone.

## Notes

- Always check product labels for allergens. The app helps you plan meals; it isn't medical or
  nutrition advice.
- The food list comes from USDA FoodData Central (public domain). The fonts are Inter and Space
  Grotesk, under the SIL Open Font License (see `fonts/`).
