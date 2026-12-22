import { z } from "zod";
import { unitSchema } from "./units";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((v) => v || null);

export const recipeIngredientInputSchema = z.object({
  section: optionalText(100),
  rawText: z.string().trim().min(1).max(500),
  quantity: z.number().positive().max(1_000_000).nullable().default(null),
  unit: unitSchema.nullable().default(null),
  ingredientId: z.uuid().nullable().default(null),
  note: optionalText(500),
  optional: z.boolean().default(false),
  excludeFromNutrition: z.boolean().default(false),
});

export const recipeStepInputSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  ingredientPositions: z
    .array(z.number().int().min(0).max(199))
    .max(200)
    .nullable()
    .default(null)
    .transform((positions) =>
      positions === null ? null : [...new Set(positions)],
    ),
});

const tagSchema = z.string().trim().min(1).max(40);

/** Drops tags that differ only in case; the first spelling wins. */
export function uniqueTags(tags: readonly string[]) {
  const seen = new Set<string>();
  return tags.filter((tag) => {
    const key = tag.toLocaleLowerCase("de");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const recipeTagRenameSchema = z.object({
  from: tagSchema,
  to: tagSchema,
});

export const recipeTagDeleteSchema = z.object({ tag: tagSchema });

export const recipeInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: optionalText(5000),
    servings: z.number().int().min(1).max(100).default(2),
    prepMinutes: z.number().int().min(0).max(10_000).nullable().default(null),
    cookMinutes: z.number().int().min(0).max(10_000).nullable().default(null),
    sourceUrl: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .nullable()
      .default(null),
    categoryId: z.uuid().nullable().default(null),
    tags: z.array(tagSchema).max(20).default([]).transform(uniqueTags),
    ingredients: z.array(recipeIngredientInputSchema).max(200).default([]),
    steps: z.array(recipeStepInputSchema).max(100).default([]),
  })
  .superRefine((input, ctx) => {
    for (const [index, step] of input.steps.entries()) {
      if (
        step.ingredientPositions?.some(
          (position) => position >= input.ingredients.length,
        )
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Ingredient position is outside the recipe",
          path: ["steps", index, "ingredientPositions"],
        });
      }
    }
  });

export const recipeCookedInputSchema = z.object({
  requestId: z.uuid(),
});

export type RecipeInput = z.input<typeof recipeInputSchema>;
export type RecipeIngredientInput = z.input<typeof recipeIngredientInputSchema>;

export const recipeSorts = [
  "recent",
  "rating",
  "cooked",
  "time",
  "title",
] as const;
export type RecipeSort = (typeof recipeSorts)[number];

/** A repeated query parameter arrives as a string once and as an array after. */
const queryList = z
  .union([z.string(), z.array(z.string())])
  .transform((value) => (Array.isArray(value) ? value : [value]))
  .pipe(z.array(z.string().trim().min(1).max(40)).max(20));

/** Library filters: all given labels must match (AND). */
export const recipeListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  tag: queryList.optional(),
  maxMinutes: z.coerce.number().int().min(1).max(10_000).optional(),
  minRating: z.coerce.number().int().min(1).max(5).optional(),
  sort: z.enum(recipeSorts).optional(),
});
