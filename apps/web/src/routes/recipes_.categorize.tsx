import { createFileRoute } from "@tanstack/react-router";
import { BackLink, PageHeader } from "@/components/page";
import { RecipeCategorize } from "@/components/recipes/recipe-categorize";
import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/recipes_/categorize")({
  component: CategorizeRecipes,
});

function CategorizeRecipes() {
  return (
    <>
      <PageHeader
        title={m["recipes.categorize"]()}
        back={<BackLink to="/recipes" label={m.nav_recipes()} />}
      />
      <RecipeCategorize />
    </>
  );
}
