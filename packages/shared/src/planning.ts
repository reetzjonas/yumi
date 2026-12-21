import { z } from "zod";

const servings = z.number().int().min(1).max(100);
const plannedFor = z.iso.date().nullable();
const mealTitle = z.string().trim().min(1).max(200);
const mealNote = z.string().trim().max(2000).nullable();

export const queueEntryInputSchema = z
  .object({
    recipeId: z.uuid().nullable().optional(),
    title: mealTitle.nullable().optional(),
    note: mealNote.optional(),
    servings,
    plannedFor: plannedFor.default(null),
  })
  .refine((value) => Boolean(value.recipeId) !== Boolean(value.title));

export const queueEntryUpdateSchema = z
  .object({
    servings: servings.optional(),
    title: mealTitle.optional(),
    note: mealNote.optional(),
    plannedFor: plannedFor.optional(),
    status: z.enum(["cooked", "skipped"]).optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export const queueOrderSchema = z.object({
  ids: z.array(z.uuid()).refine((ids) => new Set(ids).size === ids.length),
});

export const queueShoppingPreviewSchema = z.object({
  ids: z
    .array(z.uuid())
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length),
  locale: z.enum(["de", "en"]).default("de"),
});

export const queueShoppingInputSchema = queueShoppingPreviewSchema.extend({
  listId: z.uuid(),
  version: z.string().regex(/^[0-9a-f]{64}$/),
  requestId: z.uuid(),
  /** keys of the preview rows to add; without it every row that is not a pantry staple */
  keys: z.array(z.string().min(1).max(210)).max(2000).optional(),
});

/** A calendar day in the user's local time zone, as `YYYY-MM-DD` like `plannedFor`. */
export function localDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export type PlanSection = "today" | "overdue" | "upcoming" | "undated";

export function planSection(
  plannedFor: string | null,
  today: string,
): PlanSection {
  if (plannedFor === null) return "undated";
  if (plannedFor === today) return "today";
  return plannedFor < today ? "overdue" : "upcoming";
}

const sectionRank: Record<PlanSection, number> = {
  today: 0,
  overdue: 1,
  upcoming: 2,
  undated: 3,
};

/**
 * Arranges queued meals (given in queue order) for the today screen: the hero is
 * the first meal planned for today; the rest are the other meals for today,
 * then overdue ones (oldest first), then upcoming ones by date, then undated
 * ones. Meals on the same day keep their queue order.
 */
export function arrangePlan<T extends { plannedFor: string | null }>(
  entries: readonly T[],
  today: string,
): { hero: T | undefined; rest: T[] } {
  const sorted = [...entries].sort(
    (a, b) =>
      sectionRank[planSection(a.plannedFor, today)] -
        sectionRank[planSection(b.plannedFor, today)] ||
      (a.plannedFor ?? "").localeCompare(b.plannedFor ?? ""),
  );
  const [first] = sorted;
  return first && planSection(first.plannedFor, today) === "today"
    ? { hero: first, rest: sorted.slice(1) }
    : { hero: undefined, rest: sorted };
}

export const queueRemovalSchema = z.object({
  removeItems: z.enum(["true", "false"]).default("false"),
});
