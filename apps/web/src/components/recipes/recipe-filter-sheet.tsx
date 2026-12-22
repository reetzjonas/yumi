import { Link } from "@tanstack/react-router";
import { type RecipeSort, recipeSorts } from "@yumi/shared";
import { X } from "lucide-react";
import type { Ref } from "react";
import { UNCATEGORIZED } from "@/components/recipes/recipe-category-sections";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { categoryName, type RecipeCategory } from "@/lib/recipe-categories";
import { noRecipeFilters, type RecipeFilters } from "@/lib/recipes";
import { m } from "@/paraglide/messages";

const TIME_LIMITS = [15, 30, 45, 60] as const;
const MIN_RATINGS = [3, 4, 5] as const;

const sortLabel = (sort: RecipeSort) =>
  ({
    recent: m["recipes.sort_recent"](),
    rating: m["recipes.sort_rating"](),
    cooked: m["recipes.sort_cooked"](),
    time: m["recipes.sort_time"](),
    title: m["recipes.sort_title"](),
  })[sort];

const timeLabel = (minutes: number) =>
  m["recipes.filter_time_max"]({ minutes });
const ratingLabel = (stars: number) =>
  m["recipes.filter_rating_min"]({ stars });

type Props = {
  readonly filters: RecipeFilters;
  readonly onFilters: (filters: RecipeFilters) => void;
  readonly category: string;
  readonly onCategory: (category: string) => void;
  readonly categories: readonly RecipeCategory[];
  readonly tags: readonly string[];
};

export function activeFilterCount(filters: RecipeFilters, category: string) {
  return (
    filters.tags.length +
    Number(filters.maxMinutes !== null) +
    Number(filters.minRating !== null) +
    Number(filters.sort !== noRecipeFilters.sort) +
    Number(category !== "")
  );
}

export function ActiveRecipeFilters({
  filters,
  onFilters,
  category,
  onCategory,
  categories,
}: Omit<Props, "tags">) {
  const openCategory = categories.find((item) => item.id === category);
  const chips = [
    ...(category
      ? [
          {
            key: "category",
            label: openCategory
              ? categoryName(openCategory)
              : m["recipes.category_uncategorized"](),
            remove: () => onCategory(""),
          },
        ]
      : []),
    ...filters.tags.map((tag) => ({
      key: `tag-${tag}`,
      label: tag,
      remove: () =>
        onFilters({ ...filters, tags: filters.tags.filter((t) => t !== tag) }),
    })),
    ...(filters.maxMinutes === null
      ? []
      : [
          {
            key: "time",
            label: timeLabel(filters.maxMinutes),
            remove: () => onFilters({ ...filters, maxMinutes: null }),
          },
        ]),
    ...(filters.minRating === null
      ? []
      : [
          {
            key: "rating",
            label: ratingLabel(filters.minRating),
            remove: () => onFilters({ ...filters, minRating: null }),
          },
        ]),
    ...(filters.sort === noRecipeFilters.sort
      ? []
      : [
          {
            key: "sort",
            label: sortLabel(filters.sort),
            remove: () => onFilters({ ...filters, sort: noRecipeFilters.sort }),
          },
        ]),
  ];
  if (chips.length === 0) return null;
  return (
    <ul className="chip-row recipe-active-filters">
      {chips.map((chip) => (
        <li key={chip.key}>
          <button
            type="button"
            className="chip"
            aria-pressed="true"
            aria-label={m["recipes.filter_remove"]({ label: chip.label })}
            onClick={chip.remove}
          >
            {chip.label}
            <X size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Filters and sort order of the library in a sheet (issue #119). Changes apply
 * at once, so the list behind the sheet is already filtered when it closes.
 */
export function RecipeFilterSheet({
  sheetRef,
  filters,
  onFilters,
  category,
  onCategory,
  categories,
  tags,
}: Props & { readonly sheetRef: Ref<HTMLDialogElement> }) {
  const toggle = <T,>(current: T | null, value: T) =>
    current === value ? null : value;
  return (
    <Sheet ref={sheetRef} title={m["recipes.filter_title"]()}>
      <div className="recipe-filters">
        <fieldset className="settings-group">
          <legend>{m["recipes.sort"]()}</legend>
          <div className="chip-row">
            {recipeSorts.map((sort) => (
              <button
                key={sort}
                type="button"
                className="chip"
                aria-pressed={filters.sort === sort}
                onClick={() => onFilters({ ...filters, sort })}
              >
                {sortLabel(sort)}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="recipe-filter-category">
            {m["recipes.category"]()}
          </label>
          <select
            id="recipe-filter-category"
            value={category}
            onChange={(event) => onCategory(event.target.value)}
          >
            <option value="">{m["recipes.filter_all_categories"]()}</option>
            {categories
              .filter((item) => !item.hidden || item.id === category)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {categoryName(item)}
                </option>
              ))}
            <option value={UNCATEGORIZED}>
              {m["recipes.category_uncategorized"]()}
            </option>
          </select>
        </div>
        <fieldset className="settings-group">
          <legend>{m["recipes.tags"]()}</legend>
          {tags.length === 0 ? (
            <p className="meta">{m["recipes.tags_none"]()}</p>
          ) : (
            <div className="chip-row">
              {tags.map((tag) => {
                const active = filters.tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    className="chip"
                    aria-pressed={active}
                    onClick={() =>
                      onFilters({
                        ...filters,
                        tags: active
                          ? filters.tags.filter((t) => t !== tag)
                          : [...filters.tags, tag],
                      })
                    }
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          )}
          <Link to="/recipes/tags" className="meta recipe-filters-link">
            {m["recipes.tags_manage"]()}
          </Link>
        </fieldset>
        <fieldset className="settings-group">
          <legend>{m["recipes.filter_time"]()}</legend>
          <div className="chip-row">
            {TIME_LIMITS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className="chip"
                aria-pressed={filters.maxMinutes === minutes}
                onClick={() =>
                  onFilters({
                    ...filters,
                    maxMinutes: toggle(filters.maxMinutes, minutes),
                  })
                }
              >
                {timeLabel(minutes)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="settings-group">
          <legend>{m["recipes.filter_rating"]()}</legend>
          <div className="chip-row">
            {MIN_RATINGS.map((stars) => (
              <button
                key={stars}
                type="button"
                className="chip"
                aria-pressed={filters.minRating === stars}
                onClick={() =>
                  onFilters({
                    ...filters,
                    minRating: toggle(filters.minRating, stars),
                  })
                }
              >
                {ratingLabel(stars)}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="settings-actions">
          <Button
            variant="outline"
            onClick={() => {
              onFilters(noRecipeFilters);
              onCategory("");
            }}
          >
            {m["recipes.reset_filters"]()}
          </Button>
          <form method="dialog">
            <Button type="submit" className="recipe-filters-done">
              {m["recipes.filter_done"]()}
            </Button>
          </form>
        </div>
      </div>
    </Sheet>
  );
}
