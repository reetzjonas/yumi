import { describe, expect, test } from "bun:test";
import { ingredientInputSchema } from "./catalog";
import {
  calculateRecipeNutrition,
  ingredientWeightG,
  type NutritionLineStatus,
  type NutritionValues,
  nutritionForPortions,
  nutritionPer100g,
  nutritionValuesSchema,
  type RecipeNutritionLine,
  weightFactorForUnit,
} from "./nutrition";
import type { Unit } from "./units";

const profile: NutritionValues = {
  energyKcal: 200,
  proteinG: 12,
  fatG: 8,
  carbsG: 30,
  sugarG: 4,
  fiberG: 6,
  saltG: 0.25,
};
const ingredient = {
  nutritionPer100g: profile,
  densityGPerMl: 0.8,
  pieceWeightG: 50,
};
const line: RecipeNutritionLine = { quantity: 100, unit: "g", ingredient };

describe("nutrition input", () => {
  test("missing nutrition stays unknown while a complete profile is retained", () => {
    expect(
      ingredientInputSchema.parse({ nameEn: "Unknown" }).nutritionPer100g,
    ).toBeNull();
    expect(nutritionValuesSchema.parse(profile)).toEqual(profile);
  });

  test.each([
    "energyKcal",
    "proteinG",
    "fatG",
    "carbsG",
    "sugarG",
    "fiberG",
    "saltG",
  ] as const)(
    "%s must be present, finite, nonnegative, and within its cap",
    (key) => {
      const { [key]: _omitted, ...incomplete } = profile;
      expect(nutritionValuesSchema.safeParse(incomplete).success).toBe(false);
      for (const value of [-1, Number.NaN, Infinity, -Infinity]) {
        expect(
          nutritionValuesSchema.safeParse({ ...profile, [key]: value }).success,
        ).toBe(false);
      }
      const cap = key === "energyKcal" ? 1000 : 100;
      expect(
        nutritionValuesSchema.safeParse({ ...profile, [key]: cap }).success,
      ).toBe(true);
      expect(
        nutritionValuesSchema.safeParse({ ...profile, [key]: cap + 0.01 })
          .success,
      ).toBe(false);
    },
  );
});

describe("nutritionForPortions", () => {
  test("scales every nutrient to the selected number of portions", () => {
    expect(nutritionForPortions(profile, 3)).toEqual({
      energyKcal: 600,
      proteinG: 36,
      fatG: 24,
      carbsG: 90,
      sugarG: 12,
      fiberG: 18,
      saltG: 0.75,
    });
    expect(nutritionForPortions(profile, 1)).toEqual(profile);
  });
});

describe("nutritionPer100g", () => {
  test("scales per-serving values to 100 g of the counted raw weight", () => {
    expect(nutritionPer100g(profile, 400)).toEqual(
      nutritionForPortions(profile, 0.25),
    );
  });

  test("has no value without a weight", () => {
    expect(nutritionPer100g(profile, 0)).toBeNull();
  });
});

describe("calculateRecipeNutrition", () => {
  test.each([
    ["g", 33, 33],
    ["kg", 0.25, 250],
    ["ml", 125, 100],
    ["l", 0.5, 400],
    ["tbsp", 2, 24],
    ["tsp", 2, 8],
    ["cup", 1, 192],
    ["pcs", 3, 150],
    [null, 2, 100],
  ] as const)(
    "converts %s to grams before dividing the whole recipe by servings",
    (unit, quantity, grams) => {
      const result = calculateRecipeNutrition(
        [{ quantity, unit, ingredient }],
        3,
      );

      expect(result).toEqual({
        perServing: {
          energyKcal: (200 * grams) / 100 / 3,
          proteinG: (12 * grams) / 100 / 3,
          fatG: (8 * grams) / 100 / 3,
          carbsG: (30 * grams) / 100 / 3,
          sugarG: (4 * grams) / 100 / 3,
          fiberG: (6 * grams) / 100 / 3,
          saltG: (0.25 * grams) / 100 / 3,
        },
        weightPerServingG: grams / 3,
        includedIngredients: 1,
        totalIngredients: 1,
        ignoredIngredients: 0,
        lines: [{ status: "counted", weightG: grams }],
      });
    },
  );

  test("aggregates only covered lines and explains every missing line", () => {
    const result = calculateRecipeNutrition(
      [
        line,
        { ...line, quantity: null },
        { ...line, ingredient: null },
        { ...line, ingredient: { ...ingredient, nutritionPer100g: null } },
        {
          ...line,
          unit: "ml",
          ingredient: { ...ingredient, densityGPerMl: null },
        },
        {
          ...line,
          unit: null,
          ingredient: { ...ingredient, pieceWeightG: null },
        },
        { ...line, quantity: 50 },
      ],
      2,
    );

    expect(result).toEqual({
      perServing: {
        energyKcal: 150,
        proteinG: 9,
        fatG: 6,
        carbsG: 22.5,
        sugarG: 3,
        fiberG: 4.5,
        saltG: 0.1875,
      },
      weightPerServingG: 75,
      includedIngredients: 2,
      totalIngredients: 7,
      ignoredIngredients: 0,
      lines: [
        { status: "counted", weightG: 100 },
        { status: "missing", reason: "quantity" },
        { status: "missing", reason: "unlinked" },
        { status: "missing", reason: "nutrition" },
        { status: "missing", reason: "conversion" },
        { status: "missing", reason: "conversion" },
        { status: "counted", weightG: 50 },
      ],
    });
  });

  test("explicitly excluded lines leave the sum and the coverage denominator", () => {
    const result = calculateRecipeNutrition(
      [
        line,
        { ...line, excludeFromNutrition: true },
        { ...line, quantity: null },
      ],
      2,
    );

    expect(result).toEqual({
      perServing: {
        energyKcal: 100,
        proteinG: 6,
        fatG: 4,
        carbsG: 15,
        sugarG: 2,
        fiberG: 3,
        saltG: 0.125,
      },
      weightPerServingG: 50,
      includedIngredients: 1,
      totalIngredients: 2,
      ignoredIngredients: 1,
      lines: [
        { status: "counted", weightG: 100 },
        { status: "ignored" },
        { status: "missing", reason: "quantity" },
      ],
    });
  });

  test.each(["bunch", "can", "pack"] as const)(
    "%s has no gram weight without a pack size, even with density and piece weight",
    (unit) => {
      const result = calculateRecipeNutrition([line, { ...line, unit }], 1);

      expect(result).toMatchObject({
        perServing: profile,
        includedIngredients: 1,
        lines: [
          { status: "counted", weightG: 100 },
          { status: "missing", reason: "conversion" },
        ],
      });
    },
  );

  test("a recipe without lines has no nutrition", () => {
    expect(calculateRecipeNutrition([], 2)).toBeNull();
  });

  test.each([
    [
      { ...line, quantity: null },
      { status: "missing", reason: "quantity" },
    ],
    [
      { ...line, ingredient: null },
      { status: "missing", reason: "unlinked" },
    ],
    [
      { ...line, unit: "pack" },
      { status: "missing", reason: "conversion" },
    ],
    [{ ...line, excludeFromNutrition: true }, { status: "ignored" }],
  ] satisfies readonly (readonly [RecipeNutritionLine, NutritionLineStatus])[])(
    "has no values but keeps the line status when nothing counts: %p",
    (only, status) => {
      expect(calculateRecipeNutrition([only], 2)).toMatchObject({
        perServing: null,
        weightPerServingG: 0,
        includedIngredients: 0,
        lines: [status],
      });
    },
  );

  test("known zero quantities and complete zero profiles still count as covered", () => {
    const zeroProfile: NutritionValues = {
      energyKcal: 0,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      sugarG: 0,
      fiberG: 0,
      saltG: 0,
    };

    const result = calculateRecipeNutrition(
      [
        { ...line, quantity: 0 },
        {
          ...line,
          ingredient: { ...ingredient, nutritionPer100g: zeroProfile },
        },
      ],
      2,
    );

    expect(result).toEqual({
      perServing: zeroProfile,
      weightPerServingG: 50,
      includedIngredients: 2,
      totalIngredients: 2,
      ignoredIngredients: 0,
      lines: [
        { status: "counted", weightG: 0 },
        { status: "counted", weightG: 100 },
      ],
    });
  });
});

describe("ingredientWeightG", () => {
  const bare = {
    nutritionPer100g: profile,
    densityGPerMl: null,
    pieceWeightG: null,
  };

  test("cans, packs and bunches weigh the first pack size that has a weight", () => {
    const packSizes = [
      { quantity: 8, unit: "pcs" },
      { quantity: 400, unit: "g" },
    ];
    expect(ingredientWeightG(2, "can", { ...bare, packSizes })).toBe(800);
    expect(ingredientWeightG(0.5, "pack", { ...bare, packSizes })).toBe(200);
    expect(
      ingredientWeightG(1, "bunch", {
        ...bare,
        packSizes: [{ quantity: 30, unit: "g" }],
      }),
    ).toBe(30);
  });

  test("a pack counted in pieces or millilitres uses the piece weight or density", () => {
    expect(
      ingredientWeightG(1, "pack", {
        ...bare,
        pieceWeightG: 60,
        packSizes: [{ quantity: 6, unit: "pcs" }],
      }),
    ).toBe(360);
    expect(
      ingredientWeightG(1, "can", {
        ...bare,
        densityGPerMl: 0.97,
        packSizes: [{ quantity: 400, unit: "ml" }],
      }),
    ).toBeCloseTo(388);
  });

  test("a pinch has a fixed weight and a pack without sizes stays unknown", () => {
    expect(ingredientWeightG(2, "pinch", bare)).toBeCloseTo(0.8);
    expect(ingredientWeightG(1, "pack", bare)).toBeNull();
    expect(ingredientWeightG(1, "tbsp", bare)).toBeNull();
  });

  test("recipe nutrition counts a can through its pack size", () => {
    const result = calculateRecipeNutrition(
      [
        {
          quantity: 1,
          unit: "can",
          ingredient: { ...bare, packSizes: [{ quantity: 400, unit: "g" }] },
        },
      ],
      2,
    );
    expect(result?.perServing?.energyKcal).toBe(400);
    expect(result?.lines).toEqual([{ status: "counted", weightG: 400 }]);
  });

  test("a gram conversion per unit makes that unit weigh the entered grams", () => {
    const weigh = (unit: Unit, quantity: number) => {
      const { densityGPerMl, pieceWeightG, packSize } = weightFactorForUnit(
        unit,
        30,
      );
      return ingredientWeightG(quantity, unit, {
        ...bare,
        densityGPerMl: densityGPerMl ?? null,
        pieceWeightG: pieceWeightG ?? null,
        packSizes: packSize ? [packSize] : [],
      });
    };
    expect(weigh("bunch", 2)).toBe(60);
    expect(weigh("pcs", 2)).toBe(60);
    expect(weigh("tbsp", 2)).toBeCloseTo(60);
    expect(weigh("l", 0.5)).toBeCloseTo(15);
    expect(weightFactorForUnit("g", 30)).toEqual({});
  });
});
