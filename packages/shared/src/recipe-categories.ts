import { z } from "zod";
import { pictogramKeySchema } from "./pictograms";

/**
 * Curated dish types every household starts with (ADR 0019). The key is
 * stable; names are translated in the UI until a household renames one.
 * Synonyms (lowercase, de + en) map schema.org recipeCategory and keywords;
 * the first category in this order that matches wins, so "pizza" and
 * "flammkuchen" reach savory-bakes before "kuchen" reaches baking.
 */
export const DEFAULT_RECIPE_CATEGORIES = [
  {
    key: "casseroles",
    de: "Aufläufe & Gratins",
    en: "Casseroles & bakes",
    icon: "🫕",
    synonyms: ["auflauf", "aufläufe", "gratin", "casserole", "bake"],
  },
  {
    key: "stews",
    de: "Eintöpfe & Currys",
    en: "Stews & curries",
    icon: "🍲",
    synonyms: ["eintopf", "eintöpfe", "stew", "curry", "chili", "gulasch"],
  },
  {
    key: "soups",
    de: "Suppen",
    en: "Soups",
    icon: "🥣",
    synonyms: ["suppe", "suppen", "soup", "brühe", "cremesuppe"],
  },
  {
    key: "pasta",
    de: "Pasta",
    en: "Pasta",
    icon: "🍝",
    synonyms: ["pasta", "nudeln", "nudelgericht", "spaghetti", "lasagne"],
  },
  {
    key: "rice-bowls",
    de: "Reis & Bowls",
    en: "Rice & bowls",
    icon: "🍚",
    synonyms: ["reis", "reisgericht", "rice", "risotto", "bowl", "bowls"],
  },
  {
    key: "salads",
    de: "Salate",
    en: "Salads",
    icon: "🥗",
    synonyms: ["salat", "salate", "salad", "salads"],
  },
  {
    key: "meat",
    de: "Fleischgerichte",
    en: "Meat dishes",
    icon: "🍖",
    synonyms: ["fleisch", "fleischgericht", "meat", "braten", "geflügel"],
  },
  {
    key: "fish",
    de: "Fisch & Meeresfrüchte",
    en: "Fish & seafood",
    icon: "🐟",
    synonyms: ["fisch", "fish", "meeresfrüchte", "seafood"],
  },
  {
    key: "vegetarian",
    de: "Vegetarisch",
    en: "Vegetarian",
    icon: "🥕",
    synonyms: ["vegetarisch", "vegetarian", "veggie", "gemüsegericht"],
  },
  {
    key: "vegan",
    de: "Vegan",
    en: "Vegan",
    icon: "🌱",
    synonyms: ["vegan", "vegane", "veganes"],
  },
  {
    key: "savory-bakes",
    de: "Pizza, Flammkuchen & Quiche",
    en: "Pizza, tarte flambée & quiche",
    icon: "🍕",
    synonyms: ["pizza", "flammkuchen", "quiche", "calzone", "focaccia"],
  },
  {
    key: "sides",
    de: "Beilagen",
    en: "Sides",
    icon: "🥔",
    synonyms: ["beilage", "beilagen", "side dish", "side", "sides"],
  },
  {
    key: "snacks",
    de: "Snacks & Vorspeisen",
    en: "Snacks & starters",
    icon: "🥨",
    synonyms: ["snack", "snacks", "vorspeise", "fingerfood", "appetizer"],
  },
  {
    key: "breakfast",
    de: "Frühstück",
    en: "Breakfast",
    icon: "🥞",
    synonyms: ["frühstück", "breakfast", "brunch"],
  },
  {
    key: "desserts",
    de: "Desserts",
    en: "Desserts",
    icon: "🍮",
    synonyms: ["dessert", "desserts", "nachspeise", "nachtisch", "süßspeise"],
  },
  {
    key: "baking",
    de: "Kuchen & Gebäck",
    en: "Cakes & pastries",
    icon: "🍰",
    synonyms: ["backen", "kuchen", "torte", "gebäck", "cake", "baking"],
  },
  {
    key: "drinks",
    de: "Getränke",
    en: "Drinks",
    icon: "🍹",
    synonyms: ["getränk", "getränke", "drink", "drinks", "smoothie"],
  },
] as const satisfies readonly {
  key: string;
  de: string;
  en: string;
  icon: z.infer<typeof pictogramKeySchema>;
  synonyms: readonly string[];
}[];

export type DefaultRecipeCategoryKey =
  (typeof DEFAULT_RECIPE_CATEGORIES)[number]["key"];

export const DEFAULT_RECIPE_CATEGORY_KEYS = DEFAULT_RECIPE_CATEGORIES.map(
  (category) => category.key,
) as [DefaultRecipeCategoryKey, ...DefaultRecipeCategoryKey[]];

export function defaultRecipeCategory(key: string | null) {
  return DEFAULT_RECIPE_CATEGORIES.find((category) => category.key === key);
}

const categoryName = z.string().trim().min(1).max(60);

export const recipeCategoryCreateSchema = z.object({
  name: categoryName,
  icon: pictogramKeySchema.nullable().default(null),
});

/** name null puts a default category back to its translated name. */
export const recipeCategoryUpdateSchema = z
  .object({
    name: categoryName.nullable().optional(),
    icon: pictogramKeySchema.nullable().optional(),
    hidden: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "nothing_to_update",
  });

export const recipeCategoryAssignmentsSchema = z.object({
  assignments: z
    .array(
      z.object({
        recipeId: z.uuid(),
        categoryId: z.uuid().nullable(),
      }),
    )
    .min(1)
    .max(500),
});

const normalize = (text: string) => text.trim().toLocaleLowerCase("de");

/** A word ends in a synonym: "Kartoffelauflauf" is an Auflauf. */
function wordMatches(word: string, synonym: string) {
  return word === synonym || (synonym.length >= 4 && word.endsWith(synonym));
}

/**
 * Picks the category for import hints (schema.org recipeCategory first, then
 * keywords). The first hint that names a category wins; a household's own
 * names match before the default synonyms. No match means uncategorized.
 */
export function matchRecipeCategory<
  T extends { id: string; key: string | null; name: string | null },
>(hints: readonly string[], categories: readonly T[]): T | null {
  for (const hint of hints) {
    const text = normalize(hint);
    if (!text) continue;
    const named = categories.find(
      (category) => category.name && normalize(category.name) === text,
    );
    if (named) return named;
    const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    for (const category of categories) {
      const defaults = defaultRecipeCategory(category.key);
      if (!defaults) continue;
      const names = [defaults.de, defaults.en].map(normalize);
      if (
        names.includes(text) ||
        defaults.synonyms.some((synonym) =>
          synonym.includes(" ")
            ? text === synonym
            : words.some((word) => wordMatches(word, synonym)),
        )
      )
        return category;
    }
  }
  return null;
}
