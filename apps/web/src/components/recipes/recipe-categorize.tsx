import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/auth-layout";
import {
  type CategorySuggestion,
  RecipeCategoryReview,
} from "@/components/recipes/recipe-category-review";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ensureOk, errorMessage } from "@/lib/api-error";
import {
  categoryName,
  useCategoryMutation,
  useRecipeCategories,
} from "@/lib/recipe-categories";
import {
  noRecipeFilters,
  recipeCapabilitiesOptions,
  recipeListOptions,
} from "@/lib/recipes";
import { useMe } from "@/lib/session";
import { m } from "@/paraglide/messages";

type Assignment = { recipeId: string; categoryId: string | null };

/** Files recipes under categories: by multi-select, or from reviewed AI proposals. */
export function RecipeCategorize() {
  const householdId = useMe()?.activeHouseholdId;
  const recipes = useQuery(
    recipeListOptions(householdId, "", noRecipeFilters, ""),
  );
  const categories = useRecipeCategories();
  const capabilities = useQuery(recipeCapabilitiesOptions(householdId));
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState("");
  const [review, setReview] = useState<CategorySuggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const assign = useCategoryMutation((assignments: Assignment[]) =>
    api["recipe-categories"].assignments.$post({ json: { assignments } }),
  );
  const suggest = useMutation({
    mutationFn: async () =>
      (
        await ensureOk(await api["recipe-categories"].suggestions.$post())
      ).json(),
    onSuccess: ({ suggestions }) => {
      setError(null);
      setReview(suggestions);
    },
    onError: (cause) => setError(errorMessage(cause)),
  });
  const visible = categories.data?.filter((category) => !category.hidden) ?? [];
  const names = new Map(
    categories.data?.map((category) => [category.id, categoryName(category)]),
  );
  const rows = recipes.data?.filter(
    (recipe) => showAll || recipe.categoryId === null,
  );

  function save(assignments: Assignment[], done: () => void) {
    setError(null);
    assign.mutate(assignments, {
      onSuccess: () => {
        toast.success(
          m["recipes.categorize_done"]({ count: assignments.length }),
        );
        done();
      },
      onError: (cause) => setError(errorMessage(cause)),
    });
  }

  return (
    <div className="recipe-library">
      <p className="meta">{m["recipes.categorize_intro"]()}</p>
      <div className="recipe-actions">
        <Button asChild variant="outline">
          <Link to="/recipes/categories">
            {m["recipes.categories_manage"]()}
          </Link>
        </Button>
        {capabilities.data?.categorize && (
          <Button
            variant="outline"
            disabled={suggest.isPending}
            onClick={() => suggest.mutate()}
          >
            <Sparkles aria-hidden="true" size={18} />
            {suggest.isPending
              ? m["recipes.categorize_suggesting"]()
              : m["recipes.categorize_suggest"]()}
          </Button>
        )}
      </div>
      <FormError message={error} />
      {review && categories.data ? (
        <RecipeCategoryReview
          suggestions={review}
          categories={visible}
          pending={assign.isPending}
          onApply={(assignments) => save(assignments, () => setReview(null))}
          onDiscard={() => setReview(null)}
        />
      ) : (
        <>
          <label className="categorize-toggle">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(event) => setShowAll(event.target.checked)}
            />
            {m["recipes.categorize_show_all"]()}
          </label>
          {rows?.length === 0 ? (
            <p className="meta">{m["recipes.categorize_empty"]()}</p>
          ) : (
            <ul className="categorize-list">
              {rows?.map((recipe) => (
                <li key={recipe.id} className="categorize-row">
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.has(recipe.id)}
                      onChange={(event) => {
                        const next = new Set(selected);
                        if (event.target.checked) next.add(recipe.id);
                        else next.delete(recipe.id);
                        setSelected(next);
                      }}
                    />
                    <span className="categorize-title">{recipe.title}</span>
                  </label>
                  <span className="meta">
                    {(recipe.categoryId && names.get(recipe.categoryId)) ||
                      m["recipes.category_uncategorized"]()}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="sticky-action categorize-assign">
            <select
              aria-label={m["recipes.category"]()}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            >
              <option value="">{m["recipes.category_none"]()}</option>
              {visible.map((category) => (
                <option key={category.id} value={category.id}>
                  {categoryName(category)}
                </option>
              ))}
            </select>
            <Button
              disabled={selected.size === 0 || assign.isPending}
              onClick={() =>
                save(
                  [...selected].map((recipeId) => ({
                    recipeId,
                    categoryId: target || null,
                  })),
                  () => setSelected(new Set()),
                )
              }
            >
              {m["recipes.categorize_assign"]({ count: selected.size })}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
