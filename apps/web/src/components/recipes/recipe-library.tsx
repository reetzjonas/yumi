import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  Download,
  Plus,
  Search,
  SlidersHorizontal,
  Tags,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EmptyState, PageHeader } from "@/components/page";
import { RecipeCard } from "@/components/recipes/recipe-card";
import {
  RecipeCategorySections,
  UNCATEGORIZED,
} from "@/components/recipes/recipe-category-sections";
import {
  ActiveRecipeFilters,
  activeFilterCount,
  RecipeFilterSheet,
} from "@/components/recipes/recipe-filter-sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/lib/api-error";
import { useRecipeCategories } from "@/lib/recipe-categories";
import {
  noRecipeFilters,
  type RecipeSuggestion,
  recipeListOptions,
  useRecipeTags,
} from "@/lib/recipes";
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
  const [filters, setFilters] = useState(noRecipeFilters);
  const [mode, setMode] = useState<Mode>("");
  const [category, setCategory] = useState("");
  const filterSheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => setQ(search), 200);
    return () => clearTimeout(timer);
  }, [search]);
  const recipes = useQuery(recipeListOptions(householdId, q, filters, mode));
  const categories = useRecipeCategories();
  const tags = useRecipeTags();
  const filterCount = activeFilterCount(filters, category);
  const filtered = Boolean(q || mode || filterCount);
  const firstRun = recipes.data?.length === 0 && !filtered && !search;
  const resetAll = () => {
    setFilters(noRecipeFilters);
    setMode("");
    setCategory("");
  };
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
          aria-pressed={!mode && filterCount === 0}
          onClick={resetAll}
        >
          {m["recipes.all_tags"]()}
        </button>
        <button
          type="button"
          className="chip"
          aria-haspopup="dialog"
          aria-pressed={filterCount > 0}
          onClick={() => filterSheet.current?.showModal()}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          {filterCount > 0
            ? m["recipes.filter_count"]({ count: filterCount })
            : m["recipes.filter"]()}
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
      </fieldset>
      <ActiveRecipeFilters
        filters={filters}
        onFilters={setFilters}
        category={category}
        onCategory={setCategory}
        categories={categories.data ?? []}
      />
      <RecipeFilterSheet
        sheetRef={filterSheet}
        filters={filters}
        onFilters={setFilters}
        category={category}
        onCategory={setCategory}
        categories={categories.data ?? []}
        tags={tags.data?.map((row) => row.tag) ?? []}
      />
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
              resetAll();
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
        <ul className="recipe-grid">
          {(category ? categoryRecipes : recipes.data)?.map((recipe) => (
            <li key={recipe.id}>
              <RecipeCard recipe={recipe} />
            </li>
          ))}
        </ul>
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
