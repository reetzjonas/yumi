import { expect, test } from "bun:test";
import { Readable } from "node:stream";
import { ingredient } from "@yumi/db/schema";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { createAi } from "./ai";
import { aiServer, completion } from "./ai/test-server";
import { db } from "./db";
import { householdCategories } from "./recipe-categories";
import type { RecipeHttpTransport } from "./recipe-import/transport";
import { importRecipeDraft } from "./routes/recipe-import";
import {
  client,
  createHousehold,
  householdMember,
  signUp,
} from "./test/client";

const page = `<html><head><script type="application/ld+json">${JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Recipe",
      name: "Zwiebelsuppe",
      recipeYield: "4 Portionen",
      prepTime: "PT15M",
      cookTime: "PT1H",
      image: "https://example.org/soup.png",
      recipeIngredient: ["3 Zwiebeln", "1 Prise Glitzerstaub"],
      recipeInstructions: [
        { "@type": "HowToStep", text: "Zwiebeln schneiden." },
      ],
    },
  ],
})}</script></head><body></body></html>`;
const spicePage = `<html><head><script type="application/ld+json">${JSON.stringify(
  {
    "@type": "Recipe",
    name: "Gewürztest",
    recipeIngredient: ["Salz und Pfeffer", "1 EL Öl"],
    recipeInstructions: [{ "@type": "HowToStep", text: "Würzen." }],
  },
)}</script></head><body></body></html>`;
const categoryPage = (category: string) =>
  `<html><head><script type="application/ld+json">${JSON.stringify({
    "@type": "Recipe",
    name: "Kürbissuppe",
    recipeCategory: category,
    keywords: "Herbst, Kürbis",
    recipeIngredient: ["1 Kürbis"],
    recipeInstructions: [{ "@type": "HowToStep", text: "Kochen." }],
  })}</script></head><body></body></html>`;
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jBmkAAAAASUVORK5CYII=",
  "base64",
);

function transportFor(html: string): RecipeHttpTransport {
  return {
    resolve: async () => [{ address: "93.184.216.34", family: 4 }],
    request: async (url) =>
      url.pathname.endsWith(".png")
        ? {
            status: 200,
            headers: new Headers({ "content-type": "image/png" }),
            body: Readable.from([png]),
          }
        : {
            status: 200,
            headers: new Headers({
              "content-type": "text/html; charset=utf-8",
            }),
            body: Readable.from([html]),
          },
  };
}
const transport = transportFor(page);
const spiceTransport = transportFor(spicePage);

async function householdId() {
  const c = await signUp(`import-${crypto.randomUUID().slice(0, 8)}`);
  return createHousehold(c, "Import");
}

test("an import returns an unsaved draft with catalog links and the image", async () => {
  const id = await householdId();
  const result = await importRecipeDraft(
    id,
    "https://example.org/zwiebelsuppe",
    transport,
  );

  expect(result.draft).toMatchObject({
    title: "Zwiebelsuppe",
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 60,
    sourceUrl: "https://example.org/zwiebelsuppe",
    steps: [{ text: "Zwiebeln schneiden." }],
  });
  const [onion, unknown] = result.draft.ingredients;
  expect(onion?.ingredientId).toEqual(expect.any(String));
  expect(unknown?.ingredientId).toEqual(expect.any(String));
  const createdId = unknown?.ingredientId;
  if (!createdId) throw new Error("missing auto-created ingredient");
  const [created] = await db
    .select({
      nameDe: ingredient.nameDe,
      householdId: ingredient.householdId,
    })
    .from(ingredient)
    .where(eq(ingredient.id, createdId));
  expect(created).toEqual({ nameDe: "Glitzerstaub", householdId: id });
  expect(result.image).toEqual({
    mimeType: "image/png",
    dataBase64: png.toString("base64"),
  });
});

test("an import files the recipe under the matching category and keeps keywords as tags", async () => {
  const id = await householdId();
  const soups = (await householdCategories(db, id)).find(
    (category) => category.key === "soups",
  );

  const matched = await importRecipeDraft(
    id,
    "https://example.org/kuerbissuppe",
    transportFor(categoryPage("Hauptspeise, Suppe")),
  );
  const unknown = await importRecipeDraft(
    id,
    "https://example.org/kuerbissuppe",
    transportFor(categoryPage("Hauptgericht")),
  );

  expect(matched.draft).toMatchObject({
    categoryId: soups?.id,
    tags: ["Herbst", "Kürbis"],
  });
  expect(unknown.draft.categoryId).toBeNull();
});

test("an import uses AI suggestions for newly created ingredients", async () => {
  const nutrition = {
    energyKcal: 120,
    proteinG: 2,
    fatG: 1,
    carbsG: 20,
    sugarG: 4,
    fiberG: 3,
    saltG: 0.02,
  };
  const server = aiServer("ollama", ({ model }) =>
    completion(
      "ollama",
      model,
      JSON.stringify({
        nameDe: "Sternenstaub",
        nameEn: "Stardust",
        synonyms: [],
        categoryKey: null,
        defaultUnit: "tsp",
        densityGPerMl: null,
        pieceWeightG: 2,
        nutritionPer100g: nutrition,
        packSizes: [],
        icon: "🍋",
        blsCode: null,
      }),
    ),
  );
  const suggestionClient = createAi(
    {
      ...server.config,
      features: {
        ...server.config.features,
        "ingredient-parse": {
          ...server.config.features["ingredient-parse"],
          enabled: false,
        },
      },
    },
    (event) => server.events.push(event),
  );

  const result = await importRecipeDraft(
    await householdId(),
    "https://example.org/zwiebelsuppe",
    transport,
    suggestionClient,
  );

  const createdId = result.draft.ingredients[1]?.ingredientId;
  if (!createdId) throw new Error("missing AI-created ingredient");
  const [created] = await db
    .select({
      nameDe: ingredient.nameDe,
      defaultUnit: ingredient.defaultUnit,
      pieceWeightG: ingredient.pieceWeightG,
      nutritionPer100g: ingredient.nutritionPer100g,
      nutritionSource: ingredient.nutritionSource,
      icon: ingredient.icon,
    })
    .from(ingredient)
    .where(eq(ingredient.id, createdId));
  expect(created).toEqual({
    nameDe: "Sternenstaub",
    defaultUnit: "tsp",
    pieceWeightG: 2,
    nutritionPer100g: nutrition,
    nutritionSource: "AI estimate",
    icon: "🍋",
  });
});

test("unquantified spice lines are excluded from nutrition during import", async () => {
  const result = await importRecipeDraft(
    await householdId(),
    "https://example.org/gewuerze",
    spiceTransport,
  );

  expect(
    result.draft.ingredients.map((line) => ({
      rawText: line.rawText,
      excludeFromNutrition: line.excludeFromNutrition,
    })),
  ).toEqual([
    { rawText: "Salz und Pfeffer", excludeFromNutrition: true },
    { rawText: "1 EL Öl", excludeFromNutrition: false },
  ]);
});

test.each([
  [
    "a page without recipe data",
    "<html><body>Hallo</body></html>",
    422,
    "import_no_recipe",
  ],
  ["a non-HTML response", null, 422, "import_failed"],
] as const)(
  "%s is rejected with the matching error code",
  async (_name, body, status, message) => {
    const failing: RecipeHttpTransport = {
      ...transport,
      request: async () => ({
        status: 200,
        headers: new Headers({
          "content-type": body ? "text/html" : "application/pdf",
        }),
        body: Readable.from([body ?? "%PDF"]),
      }),
    };
    const error = await importRecipeDraft(
      await householdId(),
      "https://example.org/x",
      failing,
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HTTPException);
    expect(error).toMatchObject({ status, message });
  },
);

test("the import endpoint rejects private targets and anonymous callers", async () => {
  const c = await householdMember("import-route");
  const blocked = await c.request("/api/recipes/import", {
    method: "POST",
    body: JSON.stringify({ url: "http://127.0.0.1/recipe" }),
  });
  expect(blocked.status).toBe(400);
  expect(await blocked.json()).toEqual({ error: "import_invalid_url" });
  const malformed = await c.request("/api/recipes/import", {
    method: "POST",
    body: JSON.stringify({ url: "file:///etc/passwd" }),
  });
  expect(malformed.status).toBe(400);
  const anonymous = await client().request("/api/recipes/import", {
    method: "POST",
    body: JSON.stringify({ url: "https://example.org/" }),
  });
  expect(anonymous.status).toBe(401);
});

test("an import completes an incomplete household ingredient and keeps its own values", async () => {
  const nutrition = {
    energyKcal: 120,
    proteinG: 2,
    fatG: 1,
    carbsG: 20,
    sugarG: 4,
    fiberG: 3,
    saltG: 0.02,
  };
  const server = aiServer("ollama", ({ model }) =>
    completion(
      "ollama",
      model,
      JSON.stringify({
        nameDe: "Glitzerstaub",
        nameEn: "Glitter dust",
        synonyms: [],
        categoryKey: "baking",
        defaultUnit: "tsp",
        densityGPerMl: 0.5,
        pieceWeightG: 2,
        nutritionPer100g: nutrition,
        packSizes: [{ quantity: 50, unit: "g" }],
        icon: null,
        blsCode: null,
      }),
    ),
  );
  const suggestionClient = createAi(
    {
      ...server.config,
      features: {
        ...server.config.features,
        "ingredient-parse": {
          ...server.config.features["ingredient-parse"],
          enabled: false,
        },
      },
    },
    (event) => server.events.push(event),
  );
  const id = await householdId();
  const [own] = await db
    .insert(ingredient)
    .values({
      householdId: id,
      nameDe: "Glitzerstaub",
      nameEn: "Glitzerstaub",
      pieceWeightG: 5,
    })
    .returning({ id: ingredient.id });
  if (!own) throw new Error("missing household ingredient");
  const read = () =>
    db
      .select({
        categoryId: ingredient.categoryId,
        densityGPerMl: ingredient.densityGPerMl,
        pieceWeightG: ingredient.pieceWeightG,
        nutritionPer100g: ingredient.nutritionPer100g,
        nutritionSource: ingredient.nutritionSource,
        packSizes: ingredient.packSizes,
      })
      .from(ingredient)
      .where(eq(ingredient.id, own.id));

  const result = await importRecipeDraft(
    id,
    "https://example.org/zwiebelsuppe",
    transport,
    suggestionClient,
  );

  expect(result.draft.ingredients[1]?.ingredientId).toBe(own.id);
  const [completed] = await read();
  expect(completed).toMatchObject({
    densityGPerMl: 0.5,
    pieceWeightG: 5,
    nutritionPer100g: nutrition,
    nutritionSource: "AI estimate",
    packSizes: [{ quantity: 50, unit: "g" }],
  });
  expect(completed?.categoryId).not.toBeNull();
  expect(server.requests()).toBe(1);

  // Complete now: a second import leaves it alone.
  await importRecipeDraft(
    id,
    "https://example.org/zwiebelsuppe",
    transport,
    suggestionClient,
  );
  expect(server.requests()).toBe(1);
});

test("without AI an incomplete household ingredient stays as it is", async () => {
  const id = await householdId();
  const [own] = await db
    .insert(ingredient)
    .values({ householdId: id, nameDe: "Glitzerstaub", nameEn: "Glitzerstaub" })
    .returning({ id: ingredient.id });

  const result = await importRecipeDraft(
    id,
    "https://example.org/zwiebelsuppe",
    transport,
    createAi(),
  );

  expect(result.draft.ingredients[1]?.ingredientId).toBe(own?.id ?? null);
  const [row] = await db
    .select({ nutritionPer100g: ingredient.nutritionPer100g })
    .from(ingredient)
    .where(eq(ingredient.id, own?.id ?? ""));
  expect(row?.nutritionPer100g).toBeNull();
});
