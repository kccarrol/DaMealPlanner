/* Meal Planner: recipes (REC-1 to REC-9). Pure functions; no DOM.

   Recipe:
     { id, name, minutes (hands-on), totalMin?, servings,
       ingredients: [{ foodId, amount (as written, "1 1/2 lb"; may be ""), as? (the words after
                       the amount, "diced carrots"; defaults to the food's name), optional? }],
       steps: [text], protein: foodId, starch: foodId|null, veg: foodId|null (REC-5),
       kind (main protein kind, for PLAN-4), leftovers: boolean (REC-6), toddler?: text (REC-7),
       own?: true (the family's), replaces?: starter id (the family's edited copy of a starter) }
   Ratings live apart, in the saved state's ratings { recipeId: "fav" | "ok" | "no" } (REC-8).

   allRecipes(starter, own)           -> starter recipes with the family's copies swapped in, then own ones
   ratingOf(ratings, id)              -> "fav" | "ok" | "no" (default "ok")
   safety(recipe, foods, settings)    -> { blocked: reason|null, leaveOut: [foodId], hazards: [{ foodId, note, avoid }],
                                          noSafePrep: boolean }  (PLAN-9, REC-9)
   validateRecipe(draft, foods)       -> [plain-language problems]; empty when it can be saved
   cleanDraft(draft)                  -> the recipe as it is saved
   proteinKind(foodId, foods)         -> the main protein kind for a food (chicken, beef, beans …)
   newRecipeId(now)                   -> a fresh recipe id
   splitAmount(text)                  -> { amount, as } from "1 1/2 lb ground beef" */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./foods.js"), require("./pantry.js"));
  else root.MP = Object.assign(root.MP || {}, factory(root.MP, root.MP));
})(typeof self !== "undefined" ? self : this, function (F, P) {
"use strict";

const RATINGS = [{ id: "fav", label: "Favorite" }, { id: "ok", label: "OK" }, { id: "no", label: "Don't plan" }];
const ratingOf = (ratings, id) => (ratings && ratings[id]) || "ok";

function allRecipes(starter, own) {
  const copies = new Map(own.filter(r => r.replaces).map(r => [r.replaces, r]));
  return [...starter.map(r => copies.get(r.id) || r), ...own.filter(r => !r.replaces)];
}

// The household's under-4s get prep notes (SET-1: a child's age).
const hasToddler = settings => (settings.children || []).some(c => c.age < 4);

function safety(recipe, foods, settings) {
  const out = { blocked: null, leaveOut: [], hazards: [], noSafePrep: false };
  for (const ing of recipe.ingredients) {
    const f = foods.byId(ing.foodId);
    if (!f) continue;
    const why = P.blockedBy(f, settings);
    if (why) {
      if (ing.optional) out.leaveOut.push(f.id);
      else if (!out.blocked) out.blocked = `${why} (${f.name.toLowerCase()})`;
    }
    if (f.hazard && hasToddler(settings) && !ing.optional) {
      const ages = (settings.children || []).map(c => c.age);
      const avoid = f.hazard === "avoid" && ages.some(a => a < (f.avoidAge || 4));
      if (f.hazard === "prepare" || avoid) out.hazards.push({ foodId: f.id, note: f.hazardNote || "", avoid });
      if (avoid) out.noSafePrep = true;
    }
  }
  return out;
}

const PROTEIN_KINDS = { chicken: /chicken|drumstick/i, beef: /beef|chuck|sirloin|steak/i, turkey: /turkey/i, pork: /pork|sausage|bacon|ham\b|hot dog/i,
  fish: /salmon|cod|tilapia|tuna|fish|shrimp/i, egg: /^eggs?$/i, tofu: /tofu/i, lentils: /lentil|split pea/i, beans: /bean|chickpea/i };
function proteinKind(foodId, foods) {
  const f = foods.byId(foodId);
  if (!f) return "other";
  for (const [k, re] of Object.entries(PROTEIN_KINDS)) if (re.test(f.name)) return k;
  if (f.aisle === "dairy") return "dairy";
  return "other";
}

const NUM = String.raw`(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?|[½⅓⅔¼¾])`;
const UNITS = ["fl oz", "oz", "lb", "lbs", "cups", "cup", "tbsp", "tsp", "cans", "can", "cloves", "clove", "stalks", "stalk", "slices", "slice",
  "bunch", "bunches", "packet", "packets", "package", "head", "heads", "pint", "quart", "jar", "bag", "pinch", "g", "kg", "ml"];
const AMOUNT = new RegExp(`^(${NUM})(?:\\s+(${UNITS.map(u => u.replace(" ", "\\s")).join("|")})\\b)?\\s*(.*)$`, "i");
function splitAmount(text) {
  const t = String(text || "").trim();
  const m = t.match(AMOUNT);
  if (!m) return { amount: "", as: t };
  return { amount: m[1] + (m[2] ? " " + m[2] : ""), as: m[3] };
}

const newId = (now = Date.now()) => "r" + now.toString(36) + Math.floor(Math.random() * 1296).toString(36);

function validate(d, foods) {
  const problems = [];
  if (!String(d.name || "").trim()) problems.push("Give the recipe a name.");
  const mins = Number(d.minutes);
  if (!Number.isInteger(mins) || mins < 1 || mins > 600) problems.push("Hands-on time must be a whole number of minutes, from 1 to 600.");
  const serv = Number(d.servings);
  if (!Number.isInteger(serv) || serv < 1 || serv > 24) problems.push("Servings must be a whole number from 1 to 24.");
  const ings = (d.ingredients || []).filter(i => i.foodId);
  if (!ings.length) problems.push("Add at least one ingredient.");
  for (const i of ings) if (!foods.byId(i.foodId)) problems.push("One of the ingredients isn't on the food list. Remove it and add it again.");
  const ids = new Set(ings.map(i => i.foodId));
  if (!d.protein) problems.push("Pick the recipe's protein.");
  else if (!ids.has(d.protein)) problems.push("The protein must be one of the ingredients.");
  if (!d.starch) problems.push("Pick the recipe's starch.");
  else if (!ids.has(d.starch)) problems.push("The starch must be one of the ingredients.");
  if (d.veg && !ids.has(d.veg)) problems.push("The vegetable must be one of the ingredients.");
  return [...new Set(problems)];
}

function cleanDraft(d, foods) {
  const r = {
    id: d.id, name: String(d.name).trim().replace(/\s+/g, " "), minutes: Number(d.minutes), servings: Number(d.servings),
    protein: d.protein, starch: d.starch, veg: d.veg || null, kind: proteinKind(d.protein, foods), leftovers: !!d.leftovers,
    ingredients: d.ingredients.filter(i => i.foodId).map(i => {
      const line = { foodId: i.foodId, amount: String(i.amount || "").trim() };
      const as = String(i.as || "").trim();
      if (as) line.as = as;
      if (i.optional) line.optional = true;
      return line;
    }),
    steps: (Array.isArray(d.steps) ? d.steps : String(d.steps || "").split("\n")).map(s => s.trim()).filter(Boolean),
    own: true
  };
  if (d.totalMin) r.totalMin = d.totalMin;
  const t = String(d.toddler || "").trim();
  if (t) r.toddler = t;
  if (d.replaces) r.replaces = d.replaces;
  return r;
}

return { RATINGS, ratingOf, allRecipes, safety, hasToddler, proteinKind, splitAmount, newRecipeId: newId, validateRecipe: validate, cleanDraft };
});
