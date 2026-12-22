# 0019: Recipe categories as a household reference table

- Status: Accepted (alpha)
- Date: 2026-12-21

## Context

Recipes only had free-text tags. The library showed every distinct tag as one flat chip row, tags
fragment (case, singular/plural, de/en), and nothing answered "what kind of dish is this". Issue #119
asks for a structured dish type next to the free labels.

## Decision

- A category is one optional reference per recipe (`recipe.category_id`, `on delete set null`). Tags
  stay free labels for cross-cutting traits.
- Categories live in the household table `recipe_category` (key, name, icon, position, hidden). The
  curated default set (dish types with de/en names, icon and import synonyms) is code in
  `packages/shared/src/recipe-categories.ts`. Rows for it are created on first use, per household, with
  `key` set and `name` null: the UI shows the translated default name until the household renames it.
  Custom categories have `key` null and a name. Hiding keeps the row; hidden categories are not offered
  for new assignments, recipes in them stay. Default rows follow the code order (`position`), so a
  default added later (issue #129: vegetarian, vegan, savory bakes split from cakes) joins existing
  households next to related categories; name, icon and hidden stay the household's.
- No global table: renaming, hiding and extra categories are per household anyway, and a single
  household-scoped table keeps every query filtered by `household_id`. The cost is one small row per
  default category and household, written lazily.
- Import maps schema.org `recipeCategory`, then `keywords`, deterministically: a household's own
  category name first, then the default names and synonyms (a word ending in a synonym counts:
  "Kartoffelauflauf" is an Auflauf). Keywords also become tags. When a page has no recipe data and the
  AI extraction runs, its category hint goes through the same matcher. No match means uncategorized.
- Existing recipes are filed by multi-select without AI, or from a reviewed AI proposal list
  (`recipe-categorize`); nothing is saved before the user applies it. Filing does not touch
  `updated_at`, so library order does not change.
- Household transfer archives carry `recipeCategories` and `recipes[].categoryId` (archive-local
  handles, both optional for older archives). Import and recipe copy resolve a category in the target
  household by default key, else by name, else create a custom one. Hidden state and order of the
  source are not transferred.

## Consequences

- The library groups by category by default; search and suggestion modes keep working (a suggestion
  mode shows its own flat order).
- Part 2 of #119: a filter sheet replaces the flat tag chip row (category, all of several tags, total
  time, my rating, sort order), active filters show as removable chips. Tags stay free labels but take
  the household's spelling case-insensitively; "Tags verwalten" renames, merges and deletes them
  without touching `updated_at`. AI recipe writing and optimizing propose a category (by number from
  the visible categories) and up to four tags; optimizing never replaces a set category.
- Derived labels (vegetarian from linked ingredients, quick from total time) remain an idea.
