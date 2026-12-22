import { describe, expect, test } from "bun:test";
import {
  categoryName,
  groupByCategory,
  type RecipeCategory,
} from "./recipe-categories";

const category = (id: string, key: string | null, name: string | null) =>
  ({ id, key, name, icon: null, position: 0, hidden: false }) as RecipeCategory;

describe("categoryName", () => {
  test("translates a default until the household renames it", () => {
    expect(categoryName(category("1", "soups", null), "de")).toBe("Suppen");
    expect(categoryName(category("1", "soups", null), "en")).toBe("Soups");
    expect(categoryName(category("1", "soups", "Löffelfutter"), "en")).toBe(
      "Löffelfutter",
    );
  });
});

describe("groupByCategory", () => {
  const soups = category("a", "soups", null);
  const pasta = category("b", "pasta", null);
  const recipes = [
    { id: 1, categoryId: "b" },
    { id: 2, categoryId: null },
    { id: 3, categoryId: "a" },
    { id: 4, categoryId: "b" },
  ];

  test("orders by category, hides empty ones and puts the rest last", () => {
    const sections = groupByCategory(recipes, [
      soups,
      pasta,
      category("c", "meat", null),
    ]);
    expect(
      sections.map((s) => [
        s.category?.key ?? null,
        s.recipes.map((r) => r.id),
      ]),
    ).toEqual([
      ["soups", [3]],
      ["pasta", [1, 4]],
      [null, [2]],
    ]);
  });
});
