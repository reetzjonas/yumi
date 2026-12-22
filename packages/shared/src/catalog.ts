import { z } from "zod";
import { type NutritionValues, nutritionValuesSchema } from "./nutrition";
import { pictogramKeySchema } from "./pictograms";
import { unitSchema } from "./units";

const name = z.string().trim().min(1).max(100);

export const ingredientInputSchema = z
  .object({
    nameDe: name.optional(),
    nameEn: name.optional(),
    synonyms: z.array(name).max(20).default([]),
    categoryId: z.uuid().nullable().default(null),
    defaultUnit: unitSchema.nullable().default(null),
    densityGPerMl: z.number().positive().max(25).nullable().default(null),
    pieceWeightG: z.number().positive().max(100_000).nullable().default(null),
    nutritionPer100g: nutritionValuesSchema.nullable().default(null),
    packSizes: z
      .array(
        z.object({
          quantity: z.number().positive().max(1_000_000),
          unit: unitSchema,
        }),
      )
      .max(20)
      .default([]),
    icon: pictogramKeySchema.nullable().optional(),
  })
  .refine((v) => v.nameDe || v.nameEn, { message: "name_required" })
  .transform(({ nameDe, nameEn, ...rest }) => ({
    ...rest,
    nameDe: (nameDe ?? nameEn) as string,
    nameEn: (nameEn ?? nameDe) as string,
  }));

export type IngredientInput = z.input<typeof ingredientInputSchema>;

/** The fields an ingredient proposal may complete. */
type IngredientGaps<U extends string, I extends string> = {
  readonly categoryId: string | null;
  readonly defaultUnit: U | null;
  readonly densityGPerMl: number | null;
  readonly pieceWeightG: number | null;
  readonly nutritionPer100g: NutritionValues | null;
  readonly packSizes: { quantity: number; unit: U }[];
  readonly icon?: I | null;
};

/** Fills only what the ingredient leaves open; values the household set stay. */
export function fillIngredientGaps<U extends string, I extends string>(
  current: IngredientGaps<U, I>,
  proposal: IngredientGaps<U, I>,
) {
  return {
    categoryId: current.categoryId ?? proposal.categoryId,
    defaultUnit: current.defaultUnit ?? proposal.defaultUnit,
    densityGPerMl: current.densityGPerMl ?? proposal.densityGPerMl,
    pieceWeightG: current.pieceWeightG ?? proposal.pieceWeightG,
    nutritionPer100g: current.nutritionPer100g ?? proposal.nutritionPer100g,
    packSizes: current.packSizes.length
      ? current.packSizes
      : proposal.packSizes,
    icon: current.icon ?? proposal.icon ?? null,
  };
}

export const ingredientSearchSchema = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const parseLinesSchema = z.object({
  lines: z.array(z.string().max(500)).min(1).max(100),
});
