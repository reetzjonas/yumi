import { z } from "zod";
import { convertQuantity, type Unit, unitDimension, unitSchema } from "./units";

const grams = z.number().finite().min(0).max(100);

export const nutritionValuesSchema = z.object({
  energyKcal: z.number().finite().min(0).max(1000),
  proteinG: grams,
  fatG: grams,
  carbsG: grams,
  sugarG: grams,
  fiberG: grams,
  saltG: grams,
});

export type NutritionValues = Readonly<z.infer<typeof nutritionValuesSchema>>;

const nutrientKeys = nutritionValuesSchema.keyof().options;

/** Scales per-serving values to a chosen number of portions. */
export function nutritionForPortions(
  perServing: NutritionValues,
  portions: number,
): NutritionValues {
  return {
    energyKcal: perServing.energyKcal * portions,
    proteinG: perServing.proteinG * portions,
    fatG: perServing.fatG * portions,
    carbsG: perServing.carbsG * portions,
    sugarG: perServing.sugarG * portions,
    fiberG: perServing.fiberG * portions,
    saltG: perServing.saltG * portions,
  };
}

/**
 * Values per 100 g of the counted ingredients' raw weight; cooking losses are unknown.
 * Null when nothing with a weight counted.
 */
export function nutritionPer100g(
  perServing: NutritionValues,
  weightPerServingG: number,
): NutritionValues | null {
  if (!(weightPerServingG > 0)) return null;
  return nutritionForPortions(perServing, 100 / weightPerServingG);
}

export type RecipeNutritionLine = {
  readonly quantity: number | null;
  readonly unit: Unit | null;
  readonly ingredient: {
    readonly nutritionPer100g: NutritionValues | null;
    readonly densityGPerMl: number | null;
    readonly pieceWeightG: number | null;
    /** Bridges can, pack and bunch amounts to a weight. */
    readonly packSizes?: readonly {
      readonly quantity: number;
      readonly unit: string;
    }[];
  } | null;
  /** Intentionally left out, e.g. salt and pepper to taste. */
  readonly excludeFromNutrition?: boolean;
};

/** Why a line is missing from the sum. */
export type NutritionGap = "quantity" | "unlinked" | "nutrition" | "conversion";

/** How one recipe line feeds the sum; `weightG` covers the whole recipe. */
export type NutritionLineStatus =
  | { readonly status: "counted"; readonly weightG: number }
  | { readonly status: "missing"; readonly reason: NutritionGap }
  | { readonly status: "ignored" };

export type RecipeNutrition = {
  /** Null while no line counts. */
  readonly perServing: NutritionValues | null;
  /** Raw weight of the counted lines per serving, for values per 100 g. */
  readonly weightPerServingG: number;
  readonly includedIngredients: number;
  readonly totalIngredients: number;
  readonly ignoredIngredients: number;
  /** One status per recipe line, in line order. */
  readonly lines: readonly NutritionLineStatus[];
};

/** A pinch weighs about the same for every fine seasoning. */
const PINCH_G = 0.4;

/**
 * Weight of a recipe amount in grams. Mass, volume and count use the ingredient's
 * density and piece weight; can, pack and bunch count the first pack size that has
 * a weight; a pinch has a fixed weight. Null when nothing bridges the unit.
 */
export function ingredientWeightG(
  quantity: number,
  unit: Unit,
  ingredient: NonNullable<RecipeNutritionLine["ingredient"]>,
): number | null {
  const direct = convertQuantity(quantity, unit, "g", ingredient);
  if (direct !== null) return direct;
  if (unit === "pinch") return quantity * PINCH_G;
  if (unit !== "can" && unit !== "pack" && unit !== "bunch") return null;
  for (const pack of ingredient.packSizes ?? []) {
    const packUnit = unitSchema.safeParse(pack.unit);
    if (!packUnit.success) continue;
    const weight = convertQuantity(
      pack.quantity,
      packUnit.data,
      "g",
      ingredient,
    );
    if (weight !== null) return quantity * weight;
  }
  return null;
}

/**
 * The ingredient field that makes one `unit` weigh `grams` for
 * {@link ingredientWeightG}; empty for mass units and pinch, which need none.
 * A pack size goes in front of the existing ones, because the first with a
 * weight wins.
 */
export function weightFactorForUnit(
  unit: Unit,
  grams: number,
): {
  densityGPerMl?: number;
  pieceWeightG?: number;
  packSize?: { quantity: number; unit: "g" };
} {
  const ml = convertQuantity(1, unit, "ml");
  const dimension = unitDimension(unit);
  switch (dimension) {
    case "volume":
      return ml === null ? {} : { densityGPerMl: grams / ml };
    case "count":
      return { pieceWeightG: grams };
    case "bunch":
    case "can":
    case "pack":
      return { packSize: { quantity: grams, unit: "g" } };
    case "mass":
    case "pinch":
      return {};
    default:
      return dimension satisfies never;
  }
}

type LineResult =
  | Exclude<NutritionLineStatus, { status: "counted" }>
  | {
      readonly status: "counted";
      readonly weightG: number;
      readonly profile: NutritionValues;
    };

function lineStatus(line: RecipeNutritionLine): LineResult {
  if (line.excludeFromNutrition) return { status: "ignored" };
  if (line.quantity === null) return { status: "missing", reason: "quantity" };
  const ingredient = line.ingredient;
  if (ingredient === null) return { status: "missing", reason: "unlinked" };
  const profile = ingredient.nutritionPer100g;
  if (profile === null) return { status: "missing", reason: "nutrition" };
  const weightG = ingredientWeightG(
    line.quantity,
    line.unit ?? "pcs",
    ingredient,
  );
  if (weightG === null) return { status: "missing", reason: "conversion" };
  return { status: "counted", weightG, profile };
}

/**
 * Base quantities cover the whole recipe; servings must be positive.
 * Null only for a recipe without ingredient lines.
 */
export function calculateRecipeNutrition(
  lines: readonly RecipeNutritionLine[],
  servings: number,
): RecipeNutrition | null {
  if (lines.length === 0) return null;
  // Mutable accumulator; a zero profile here never supplies missing nutrition.
  const perServing = {
    energyKcal: 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
    sugarG: 0,
    fiberG: 0,
    saltG: 0,
  };
  const statuses: NutritionLineStatus[] = [];
  let includedIngredients = 0;
  let ignoredIngredients = 0;
  let weightG = 0;

  for (const line of lines) {
    const result = lineStatus(line);
    switch (result.status) {
      case "ignored":
        ignoredIngredients += 1;
        statuses.push(result);
        break;
      case "missing":
        statuses.push(result);
        break;
      case "counted":
        for (const nutrient of nutrientKeys) {
          perServing[nutrient] +=
            (result.profile[nutrient] * result.weightG) / 100 / servings;
        }
        weightG += result.weightG;
        includedIngredients += 1;
        statuses.push({ status: "counted", weightG: result.weightG });
        break;
      default:
        result satisfies never;
    }
  }

  return {
    perServing: includedIngredients > 0 ? perServing : null,
    weightPerServingG: weightG / servings,
    includedIngredients,
    totalIngredients: lines.length - ignoredIngredients,
    ignoredIngredients,
    lines: statuses,
  };
}
