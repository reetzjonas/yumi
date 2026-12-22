import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  ChevronLeft,
  Download,
  Plus,
  Search,
  Tags,
} from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState, PageHeader } from "@/components/page";
import { RecipeCard } from "@/components/recipes/recipe-card";
import {
  RecipeCategorySections,
  UNCATEGORIZED,
} from "@/components/recipes/recipe-category-sections";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { ensureOk, errorMessage } from "@/lib/api-error";
import { categoryName, useRecipeCategories } from "@/lib/recipe-categories";
import { type RecipeSuggestion, recipeListOptions } from "@/lib/recipes";
import { useMe } from "@/lib/session";
import { m } from "@/paraglide/messages";

const modes = ["neglected", "quick", "favorites"] as const;
type Mode = (typeof modes)[number] | "";

const modeLabel = (mode: RecipeSuggestion) =>
  mode === "neglected"
    ? m["recipes.mode_neglected"]()
    : mode === "favorites"
      ? m["recipes.mode_favorites"]()
      : m["recipes.mode_quick"]();

const modeHint = (mode: RecipeSuggestion) =>
  mode === "neglected"
    ? m["recipes.suggestions_neglected_hint"]()
    : mode === "favorites"
      ? m["recipes.suggestions_favorites_hint"]()
      : m["recipes.suggestions_quick_hint"]();

export function RecipeLibrary() {
  const householdId = useMe()?.activeHouseholdId;
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [mode, setMode] = useState<Mode>("");
  const [category, setCategory] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQ(search), 200);
    return () => clearTimeout(timer);
  }, [search]);
  const recipes = useQuery(recipeListOptions(householdId, q, tag, mode));
  const categories = useRecipeCategories();
  const tags = useQuery({
    queryKey: ["recipes", householdId, "tags"],
    queryFn: async () => (await ensureOk(await api.recipes.tags.$get())).json(),
  });
  const filtered = Boolean(q || tag || mode);
  const firstRun = recipes.data?.length === 0 && !filtered && !search;
  const openCategory = categories.data?.find((item) => item.id === category);
  const categoryRecipes = recipes.data?.filter((recipe) =>
    category === UNCATEGORIZED
      ? recipe.categoryId === null
      : recipe.categoryId === category,
  );
  const importAction = (
    <>
      <Button asChild variant="ghost">
        <Link to="/recipes/categorize" aria-label={m["recipes.categorize"]()}>
          <Tags aria-hidden="true" size={22} />
        </Link>
      </Button>
      <Button asChild variant="ghost">
        <Link to="/recipes/import" aria-label={m["recipes.import"]()}>
          <Download aria-hidden="true" size={22} />
        </Link>
      </Button>
    </>
  );

  if (firstRun) {
    return (
      <>
        <PageHeader title={m.nav_recipes()} actions={importAction} />
        <EmptyState
          icon={BookOpen}
          title={m["recipes.empty_title"]()}
          description={m["recipes.empty_description"]()}
        >
          <div className="recipe-actions">
            <Button asChild>
              <Link to="/recipes/new">
                <Plus aria-hidden="true" size={20} />
                {m["recipes.new"]()}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/recipes/import">
                <Download aria-hidden="true" size={20} />
                {m["recipes.import"]()}
              </Link>
            </Button>
          </div>
        </EmptyState>
      </>
    );
  }

  return (
    <div className="recipe-library">
      <PageHeader
        title={m.nav_recipes()}
        eyebrow={
          <span aria-live="polite">
            {recipes.data &&
              (recipes.data.length === 1
                ? m["recipes.count_one"]()
                : m["recipes.count"]({ count: recipes.data.length }))}
          </span>
        }
        actions={importAction}
      />
      <label className="search-field">
        <Search aria-hidden="true" size={20} />
        <input
          type="search"
          value={search}
          placeholder={m["recipes.search_placeholder"]()}
          aria-label={m["recipes.search"]()}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <fieldset className="recipe-tags" aria-label={m["recipes.filter_tags"]()}>
        <button
          type="button"
          className="chip"
          aria-pressed={!tag && !mode}
          onClick={() => {
            setTag("");
            setMode("");
            setCategory("");
          }}
        >
          {m["recipes.all_tags"]()}
        </button>
        {modes.map((value) => (
          <button
            key={value}
            type="button"
            className="chip"
            aria-pressed={mode === value}
            aria-describedby={mode === value ? "recipe-mode-hint" : undefined}
            onClick={() => setMode(mode === value ? "" : value)}
          >
            {modeLabel(value)}
          </button>
        ))}
        {tags.data?.map((value) => (
          <button
            key={value}
            type="button"
            className="chip"
            aria-pressed={tag === value}
            onClick={() => setTag(tag === value ? "" : value)}
          >
            {value}
          </button>
        ))}
      </fieldset>
      {mode && (
        <p id="recipe-mode-hint" className="meta">
          {modeHint(mode)}
        </p>
      )}
      {recipes.isPending ? (
        <div className="recipe-grid">
          <Skeleton className="recipe-card-skeleton" />
          <Skeleton className="recipe-card-skeleton" />
        </div>
      ) : recipes.isError ? (
        <p role="alert" className="form-error">
          {errorMessage(recipes.error)}
        </p>
      ) : recipes.data.length === 0 ? (
        <EmptyState
          icon={Search}
          title={m["recipes.no_results_title"]()}
          description={m["recipes.no_results_description"]()}
        >
          <Button
            variant="outline"
            onClick={() => {
              setSearch("");
              setTag("");
              setMode("");
              setCategory("");
            }}
          >
            {m["recipes.reset_filters"]()}
          </Button>
        </EmptyState>
      ) : !mode && !category && categories.data ? (
        <RecipeCategorySections
          recipes={recipes.data}
          categories={categories.data}
          onOpen={setCategory}
        />
      ) : (
        <>
          {category && (
            <Button
              variant="ghost"
              className="recipe-section-back"
              onClick={() => setCategory("")}
            >
              <ChevronLeft aria-hidden="true" size={18} />
              {openCategory
                ? categoryName(openCategory)
                : m["recipes.category_uncategorized"]()}
            </Button>
          )}
          <ul className="recipe-grid">
            {(categoryRecipes ?? recipes.data).map((recipe) => (
              <li key={recipe.id}>
                <RecipeCard recipe={recipe} />
              </li>
            ))}
          </ul>
        </>
      )}
      <Link
        to="/recipes/new"
        className="fab"
        aria-label={m["recipes.new"]()}
        title={m["recipes.new"]()}
      >
        <Plus aria-hidden="true" size={26} />
      </Link>
    </div>
  );
}
