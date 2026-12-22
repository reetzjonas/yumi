import { useState } from "react";
import { Button } from "@/components/ui/button";
import { categoryName, type RecipeCategory } from "@/lib/recipe-categories";
import { m } from "@/paraglide/messages";

export type CategorySuggestion = {
  recipeId: string;
  title: string;
  categoryId: string | null;
};

/** AI proposals are only a draft: each can be changed or skipped before anything is saved. */
export function RecipeCategoryReview({
  suggestions,
  categories,
  pending,
  onApply,
  onDiscard,
}: {
  suggestions: readonly CategorySuggestion[];
  categories: readonly RecipeCategory[];
  pending: boolean;
  onApply: (assignments: { recipeId: string; categoryId: string }[]) => void;
  onDiscard: () => void;
}) {
  const [choices, setChoices] = useState(
    () => new Map(suggestions.map((s) => [s.recipeId, s.categoryId ?? ""])),
  );
  const assignments = suggestions.flatMap(({ recipeId }) => {
    const categoryId = choices.get(recipeId);
    return categoryId ? [{ recipeId, categoryId }] : [];
  });
  return (
    <section className="categorize-review" aria-labelledby="review-title">
      <h2 id="review-title">{m["recipes.categorize_review_title"]()}</h2>
      <p className="meta">{m["recipes.categorize_review_hint"]()}</p>
      <ul className="categorize-list">
        {suggestions.map(({ recipeId, title }) => (
          <li key={recipeId} className="categorize-row">
            <span className="categorize-title">{title}</span>
            <select
              aria-label={title}
              value={choices.get(recipeId) ?? ""}
              onChange={(event) =>
                setChoices(new Map(choices).set(recipeId, event.target.value))
              }
            >
              <option value="">{m["recipes.category_none"]()}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {categoryName(category)}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <div className="recipe-actions">
        <Button
          disabled={pending || assignments.length === 0}
          onClick={() => onApply(assignments)}
        >
          {m["recipes.categorize_apply"]({ count: assignments.length })}
        </Button>
        <Button variant="secondary" onClick={onDiscard}>
          {m["recipes.categorize_discard"]()}
        </Button>
      </div>
    </section>
  );
}
