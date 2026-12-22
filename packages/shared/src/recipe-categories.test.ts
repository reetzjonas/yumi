import { describe, expect, test } from "bun:test";
import {
  DEFAULT_RECIPE_CATEGORIES,
  matchRecipeCategory,
} from "./recipe-categories";

type Candidate = { id: string; key: string | null; name: string | null };
const defaults: Candidate[] = DEFAULT_RECIPE_CATEGORIES.map((category) => ({
  id: category.key,
  key: category.key,
  name: null,
}));
const match = (hints: string[], categories = defaults) =>
  matchRecipeCategory(hints, categories)?.id ?? null;

describe("matchRecipeCategory", () => {
  test.each([
    [["Hauptspeise", "Suppe"], "soups"],
    [["Kartoffelauflauf"], "casseroles"],
    [["Pasta e Fagioli"], "pasta"],
    [["Salads"], "salads"],
    [["Fisch & Meeresfrüchte"], "fish"],
    [["Side Dish"], "sides"],
    [["Flammkuchen"], "savory-bakes"],
    [["Pizza"], "savory-bakes"],
    [["Apfelkuchen"], "baking"],
    [["Vegetarisch"], "vegetarian"],
    [["vegan"], "vegan"],
  ])("%j maps to %s", (hints, key) => {
    expect(match(hints)).toBe(key);
  });

  test("the first hint that names a category wins", () => {
    expect(match(["Dessert", "Suppe"])).toBe("desserts");
  });

  test.each([[["Hauptgericht", "Herbst"]], [[""]], [[]]])(
    "%j matches nothing, so the recipe stays uncategorized",
    (hints) => {
      expect(match(hints)).toBeNull();
    },
  );

  test("a household's own name wins over default synonyms and ignores case", () => {
    const own = [
      ...defaults,
      { id: "own", key: null, name: "Suppe vom Feuer" },
    ];
    expect(match(["suppe vom feuer"], own)).toBe("own");
    expect(match(["Suppe"], own)).toBe("soups");
  });
});
