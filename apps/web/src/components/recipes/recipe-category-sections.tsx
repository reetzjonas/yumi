import { ChevronRight } from "lucide-react";
import { RecipeCard } from "@/components/recipes/recipe-card";
import { Pictogram } from "@/components/ui/pictogram";
import {
  categoryName,
  groupByCategory,
  type RecipeCategory,
} from "@/lib/recipe-categories";
import type { RecipeSummary } from "@/lib/recipes";
import { m } from "@/paraglide/messages";

/** Recipes shown per section before "show all" opens the category's list. */
const PREVIEW = 4;

export const UNCATEGORIZED = "none";

export function RecipeCategorySections({
  recipes,
  categories,
  onOpen,
}: {
  recipes: readonly RecipeSummary[];
  categories: readonly RecipeCategory[];
  onOpen: (category: string) => void;
}) {
  return (
    <div className="recipe-sections">
      {groupByCategory(recipes, categories).map(
        ({ category, recipes: items }) => {
          const name = category
            ? categoryName(category)
            : m["recipes.category_uncategorized"]();
          return (
            <section
              key={category?.id ?? UNCATEGORIZED}
              className="recipe-section"
              aria-label={name}
            >
              <button
                type="button"
                className="recipe-section-head"
                aria-label={m["recipes.category_show_all"]({
                  name,
                  count: items.length,
                })}
                onClick={() => onOpen(category?.id ?? UNCATEGORIZED)}
              >
                {category && (
                  <Pictogram icon={category.icon} fallback="🍲" size={24} />
                )}
                <span className="recipe-section-name">{name}</span>
                <span className="recipe-section-count">{items.length}</span>
                <ChevronRight aria-hidden="true" size={18} />
              </button>
              <ul className="recipe-grid">
                {items.slice(0, PREVIEW).map((recipe) => (
                  <li key={recipe.id}>
                    <RecipeCard recipe={recipe} />
                  </li>
                ))}
              </ul>
            </section>
          );
        },
      )}
    </div>
  );
}
