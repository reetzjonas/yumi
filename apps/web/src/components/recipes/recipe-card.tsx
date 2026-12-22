import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { RecipeArt } from "@/components/recipes/recipe-art";
import {
  cookedAgoLabel,
  formatMinutes,
  type RecipeSummary,
  totalMinutes,
} from "@/lib/recipes";
import { m } from "@/paraglide/messages";

export function RecipeCard({ recipe }: { recipe: RecipeSummary }) {
  return (
    <Link className="recipe-card" to="/recipes/$id" params={{ id: recipe.id }}>
      <span className="recipe-card-art">
        <RecipeArt recipe={recipe} pictogramSize={64} />
        {recipe.lastCookedAt && (
          <span className="recipe-card-badge">
            {cookedAgoLabel(recipe.lastCookedAt)}
          </span>
        )}
      </span>
      <span className="recipe-card-title">{recipe.title}</span>
      <span className="recipe-card-meta">
        {[
          totalMinutes(recipe) > 0 && formatMinutes(totalMinutes(recipe)),
          recipe.tags[0],
        ]
          .filter(Boolean)
          .join(" · ")}
        {recipe.myRating !== null && (
          <span
            className="recipe-card-rating"
            role="img"
            aria-label={m["recipes.rating_value"]({ stars: recipe.myRating })}
          >
            <Star aria-hidden="true" size={12} />
            {recipe.myRating}
          </span>
        )}
      </span>
    </Link>
  );
}
