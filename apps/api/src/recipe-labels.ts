import { z } from "zod";
import { db } from "./db";
import { categoryPromptLabel, householdCategories } from "./recipe-categories";
import { householdTags, inSpellingOf } from "./recipe-tags";

const MAX_SUGGESTED_TAGS = 4;

/** The household's visible categories (picked by number) and its tags. */
export async function labelContext(householdId: string) {
  const [categories, tags] = await Promise.all([
    householdCategories(db, householdId),
    householdTags(householdId),
  ]);
  return {
    categories: categories.filter((category) => !category.hidden),
    tags: tags.map((row) => row.tag),
  };
}

export type LabelContext = Awaited<ReturnType<typeof labelContext>>;

export const labelFields = {
  category: z.number().int().min(0).nullable().default(null),
  tags: z
    .array(z.string().trim().min(1).max(40))
    .max(MAX_SUGGESTED_TAGS)
    .default([]),
};

export function labelInstructions(context: LabelContext) {
  const categories = context.categories
    .map((category, index) => `${index}: ${categoryPromptLabel(category)}`)
    .join("; ");
  const tags = context.tags.length > 0 ? context.tags.join("; ") : "none yet";
  return [
    `Set category to the number of the one dish-type category that fits best, or null: ${categories}.`,
    `Set tags to at most ${MAX_SUGGESTED_TAGS} short labels for cross-cutting traits such as diet, effort, occasion or season, never the dish type.`,
    `Prefer these existing tags with their exact spelling: ${tags}.`,
  ].join(" ");
}

/** Maps the AI's choice to a household category id and household-spelled tags. */
export function chosenLabels(
  context: LabelContext,
  answer: { category: number | null; tags: readonly string[] },
) {
  return {
    categoryId:
      answer.category === null
        ? null
        : (context.categories[answer.category]?.id ?? null),
    tags: inSpellingOf(context.tags, answer.tags),
  };
}
