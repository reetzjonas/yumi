import { createFileRoute } from "@tanstack/react-router";
import { BackLink, PageHeader } from "@/components/page";
import { RecipeCategoryManager } from "@/components/recipes/recipe-category-manager";
import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/recipes_/categories")({
  component: RecipeCategories,
});

function RecipeCategories() {
  return (
    <>
      <PageHeader
        title={m["recipes.categories_manage"]()}
        back={
          <BackLink
            to="/recipes/categorize"
            label={m["recipes.categorize"]()}
          />
        }
      />
      <RecipeCategoryManager />
    </>
  );
}
