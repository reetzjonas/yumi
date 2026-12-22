import { createFileRoute } from "@tanstack/react-router";
import { BackLink, PageHeader } from "@/components/page";
import { RecipeTagManager } from "@/components/recipes/recipe-tag-manager";
import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/recipes_/tags")({
  component: RecipeTags,
});

function RecipeTags() {
  return (
    <>
      <PageHeader
        title={m["recipes.tags_manage"]()}
        back={<BackLink to="/recipes" label={m.nav_recipes()} />}
      />
      <RecipeTagManager />
    </>
  );
}
