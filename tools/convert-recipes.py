"""One-time converter: the old app's starter dinners -> starterRecipes.js (REC-1).

Usage:  python3 -I tools/convert-recipes.py <path to old src/catalog/starter-library.json> > starterRecipes.js

The old app (kccarrol/meal-planner) has 63 starter recipes; the 27 dinners become v1's starter
set. Kept: name, hands-on and total minutes, servings, steps, toddler prep note, the leftovers tag
(REC-6) and the protein tag (the main protein kind for PLAN-4). Each ingredient line is split into
an amount as written ("1 1/2 lb") and the words after it ("ground beef"), and linked to a food on
the food list by id. Added by hand: each dinner's protein, starch and vegetable (REC-5) below.
"""
import json
import re
import sys

# REC-5: protein, starch, vegetable for each dinner, as food ids from its own ingredients.
# None = no vegetable in the recipe; the planner adds a simple side (PLAN-10).
PARTS = {
    "minestrone": ("whiteBeans", "macaroni", "zucchini"),
    "sheetPanChicken": ("chickenThighs", "potato", "carrot"),
    "turkeyChili": ("groundTurkey", "frozenCorn", "greenPepper"),
    "meatloaf": ("groundBeef", "potato", "frozenGreenBeans"),
    "macCheeseBroccoli": ("cheddar", "macaroni", "frozenBroccoli"),
    "chickenNoodleSoup": ("chickenBreast", "eggNoodles", "carrot"),
    "potRoast": ("chuckRoast", "redPotato", "carrot"),
    "crispyFish": ("cod", "rice", "peas"),
    "sweetPotatoTacos": ("blackBeans", "cornTortilla", "sweetPotato"),
    "burritoBowls": ("chickenThighs", "rice", "frozenCorn"),
    "enchiladaBake": ("chickenBreast", "cornTortilla", None),
    "turkeyRiceSkillet": ("groundTurkey", "rice", "redPepper"),
    "tortillaSoup": ("chickenThighs", "cornTortilla", "frozenCorn"),
    "friedRice": ("egg", "rice", "mixedVeg"),
    "chickenStirFry": ("chickenThighs", "jasmineRice", "broccoli"),
    "teriyakiSalmon": ("salmon", "jasmineRice", "frozenGreenBeans"),
    "coconutCurry": ("chickenThighs", "jasmineRice", "peas"),
    "lentilDal": ("redLentils", "rice", "spinach"),
    "loMein": ("groundPork", "spaghetti", "stirFryVeg"),
    "tofuStirFry": ("tofu", "jasmineRice", "stirFryVeg"),
    "turkeyBolognese": ("groundTurkey", "spaghetti", "carrot"),
    "spinachLasagna": ("ricotta", "lasagnaNoodles", "frozenSpinach"),
    "lemonChickenOrzo": ("chickenBreast", "orzo", "zucchini"),
    "sausageBeanSoup": ("sausage", "wheatBread", "kale"),
    "greekSheetPan": ("chickenThighs", "rice", "zucchini"),
    "shakshuka": ("egg", "pita", "redPepper"),
    "sheetPanPizza": ("mozzarella", "flour", "redPepper"),
}
# Ingredient lines the old app linked to the wrong food.
RELINK = {("lemonChickenOrzo", "2 cups orzo"): "orzo"}

NUM = r"(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?)"
UNITS = ["fl oz", "oz", "lb", "lbs", "cups", "cup", "tbsp", "tsp", "cans", "can", "cloves", "clove", "stalks", "stalk",
         "slices", "slice", "bunch", "bunches", "packet", "packets", "package", "head", "heads", "pint", "quart", "jar", "bag", "pinch"]
AMOUNT = re.compile(rf"^({NUM})(?:\s+({'|'.join(re.escape(u) for u in UNITS)})\b)?\s*(.*)$")


def split_line(text):
    """'1 1/2 lb ground beef' -> ('1 1/2 lb', 'ground beef'); 'hot sauce, to serve' -> ('', ...)."""
    text = re.sub(r"\s*\(optional\)\s*$", "", text.strip())
    m = AMOUNT.match(text)
    if not m:
        return "", text
    amount = m.group(1) + (" " + m.group(2) if m.group(2) else "")
    return amount, m.group(3)


def convert(lib):
    ings = {}
    for x in lib["recipeIngredients"]:
        ings.setdefault(x["recipeId"], []).append(x)
    out = []
    for r in lib["recipes"]:
        if "dinner" not in r["mealTypes"]:
            continue
        rid = r["id"]
        protein, starch, veg = PARTS[rid]
        kind = next(t.split(":", 1)[1] for t in r["tags"] if t.startswith("protein:"))
        lines = []
        for x in ings[rid]:
            amount, words = split_line(x["rawText"])
            food = RELINK.get((rid, x["rawText"]), x["ingredientId"])
            line = {"foodId": food, "amount": amount, "as": words}
            if x["optional"]:
                line["optional"] = True
            lines.append(line)
        ids = {l["foodId"] for l in lines}
        for part in (protein, starch, veg):
            if part is not None and part not in ids:
                raise SystemExit(f"{rid}: {part} is not one of its ingredients")
        rec = {"id": rid, "name": r["title"], "minutes": r["activeMin"], "totalMin": r["totalMin"], "servings": r["servings"],
               "protein": protein, "starch": starch, "veg": veg, "kind": kind, "leftovers": "leftovers" in r["tags"],
               "ingredients": lines, "steps": r["steps"]}
        if r.get("toddlerPrepNote"):
            rec["toddler"] = r["toddlerPrepNote"]
        out.append(rec)
    return out


def main():
    lib = json.load(open(sys.argv[1], encoding="utf-8"))
    recs = convert(lib)
    body = ",\n".join("  " + json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in recs)
    sys.stdout.write(f"""/* Meal Planner: the starter set of dinners (REC-1). {len(recs)} recipes.
   GENERATED by tools/convert-recipes.py from the old app's starter library, with each dinner's
   protein, starch and vegetable added by hand. Edit by hand if needed; the converter is only for
   the first import. The shape of a recipe is described at the top of recipes.js. */
(function (root, factory) {{
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MP = Object.assign(root.MP || {{}}, factory());
}})(typeof self !== "undefined" ? self : this, function () {{
"use strict";
const STARTER_RECIPES = [
{body}
];
return {{ STARTER_RECIPES }};
}});
""")


if __name__ == "__main__":
    main()
