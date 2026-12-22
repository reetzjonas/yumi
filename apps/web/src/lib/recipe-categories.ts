import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { defaultRecipeCategory } from "@yumi/shared";
import type { InferResponseType } from "hono/client";
import { api } from "@/lib/api";
import { ensureOk } from "@/lib/api-error";
import { getLocale, type Locale } from "@/lib/i18n";
import { useMe } from "@/lib/session";

export type RecipeCategory = InferResponseType<
  (typeof api)["recipe-categories"]["$get"],
  200
>[number];

/** A household's own name wins; a default category is translated until renamed. */
export function categoryName(
  category: Pick<RecipeCategory, "key" | "name">,
  locale: Locale = getLocale(),
) {
  return category.name ?? defaultRecipeCategory(category.key)?.[locale] ?? "";
}

/** One section per category that has recipes, then the uncategorized ones. */
export function groupByCategory<R extends { categoryId: string | null }>(
  recipes: readonly R[],
  categories: readonly RecipeCategory[],
) {
  const sections: { category: RecipeCategory | null; recipes: R[] }[] =
    categories.flatMap((category) => {
      const items = recipes.filter(
        (recipe) => recipe.categoryId === category.id,
      );
      return items.length > 0 ? [{ category, recipes: items }] : [];
    });
  const known = new Set(categories.map((category) => category.id));
  const loose = recipes.filter(
    (recipe) => recipe.categoryId === null || !known.has(recipe.categoryId),
  );
  return loose.length > 0
    ? [...sections, { category: null, recipes: loose }]
    : sections;
}

const categoryKey = (householdId: string | null | undefined) =>
  ["recipe-categories", householdId] as const;

export function useRecipeCategories() {
  const householdId = useMe()?.activeHouseholdId;
  return useQuery({
    queryKey: categoryKey(householdId),
    enabled: Boolean(householdId),
    queryFn: async () =>
      (await ensureOk(await api["recipe-categories"].$get())).json(),
  });
}

/** Runs a category write, then refreshes categories and the recipes filed under them. */
export function useCategoryMutation<Input>(
  run: (input: Input) => Promise<Parameters<typeof ensureOk>[0]>,
) {
  const queryClient = useQueryClient();
  const householdId = useMe()?.activeHouseholdId;
  return useMutation({
    mutationFn: async (input: Input) => {
      await ensureOk(await run(input));
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: categoryKey(householdId) }),
        queryClient.invalidateQueries({ queryKey: ["recipes", householdId] }),
      ]);
    },
  });
}
