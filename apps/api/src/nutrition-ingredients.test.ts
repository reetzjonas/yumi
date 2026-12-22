import { describe, expect, test } from "bun:test";
import { ingredient } from "@yumi/db/schema";
import { nutritionValuesSchema } from "@yumi/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { type Client, householdMember } from "./test/client";

const profile = {
  energyKcal: 210,
  proteinG: 7,
  fatG: 4,
  carbsG: 32,
  sugarG: 3,
  fiberG: 5,
  saltG: 0.12,
};
const responseSchema = z.object({
  id: z.uuid(),
  nutritionPer100g: nutritionValuesSchema.nullable(),
  nutritionSource: z.string().nullable(),
});

async function create(c: Client, values: object) {
  const res = await c.request("/api/ingredients", {
    method: "POST",
    body: JSON.stringify({ nameEn: "Nutrition fixture", ...values }),
  });
  expect(res.status).toBe(201);
  return responseSchema.parse(await res.json());
}

describe("ingredient nutrition persistence", () => {
  test("complete values persist and client provenance is ignored", async () => {
    const c = await householdMember("nutrition-persist");
    const created = await create(c, {
      nutritionPer100g: profile,
      nutritionSource: "forged source",
    });

    const read = await c.request(`/api/ingredients/${created.id}`);

    expect(read.status).toBe(200);
    expect(responseSchema.parse(await read.json())).toEqual({
      id: created.id,
      nutritionPer100g: profile,
      nutritionSource: null,
    });
  });

  test("omitted nutrition is unknown", async () => {
    const c = await householdMember("nutrition-unknown");

    const created = await create(c, {});

    expect(created).toMatchObject({
      nutritionPer100g: null,
      nutritionSource: null,
    });
  });

  test.each([
    ["unchanged", profile, "seed provenance"],
    ["changed", { ...profile, saltG: 0.25 }, null],
    ["cleared", null, null],
  ] as const)(
    "provenance follows %s household nutrition",
    async (name, nutritionPer100g, nutritionSource) => {
      const c = await householdMember(`nutrition-${name}`);
      const created = await create(c, { nutritionPer100g: profile });
      await db
        .update(ingredient)
        .set({ nutritionSource: "seed provenance" })
        .where(eq(ingredient.id, created.id));

      const updated = await c.request(`/api/ingredients/${created.id}`, {
        method: "PUT",
        body: JSON.stringify({
          nameEn: "Renamed ingredient",
          nutritionPer100g,
          nutritionSource: "forged replacement",
        }),
      });

      expect(updated.status).toBe(200);
      expect(responseSchema.parse(await updated.json())).toEqual({
        id: created.id,
        nutritionPer100g,
        nutritionSource,
      });
    },
  );

  test.each([
    { energyKcal: 200 },
    { ...profile, proteinG: -1 },
    { ...profile, energyKcal: 1001 },
    { ...profile, saltG: 101 },
  ])(
    "rejects an incomplete or invalid profile: %p",
    async (nutritionPer100g) => {
      const c = await householdMember(
        `nutrition-invalid-${crypto.randomUUID()}`,
      );

      const result = await c.request("/api/ingredients", {
        method: "POST",
        body: JSON.stringify({ nameEn: "Invalid nutrition", nutritionPer100g }),
      });

      expect(result.status).toBe(400);
    },
  );

  test("recipe detail reports per-serving nutrition and partial coverage", async () => {
    const c = await householdMember("nutrition-recipe");
    const own = await create(c, { nutritionPer100g: profile });
    const [onion] = await db
      .select({
        id: ingredient.id,
        nutritionPer100g: ingredient.nutritionPer100g,
        nutritionSource: ingredient.nutritionSource,
      })
      .from(ingredient)
      .where(eq(ingredient.key, "onion"));
    expect(onion?.nutritionSource).toBe(
      "BLS 4.0 (Max Rubner-Institut, CC BY 4.0), G480100 Speisezwiebel roh",
    );
    const created = await c.request("/api/recipes", {
      method: "POST",
      body: JSON.stringify({
        title: "Nutrition soup",
        servings: 2,
        ingredients: [
          {
            rawText: "200 g fixture",
            quantity: 200,
            unit: "g",
            ingredientId: own.id,
          },
          { rawText: "1 onion", quantity: 1, ingredientId: onion?.id },
          { rawText: "salt to taste" },
        ],
      }),
    });
    expect(created.status).toBe(201);
    const { nutrition } = z
      .object({ nutrition: z.unknown() })
      .parse(await created.json());
    const onionKcal = ((onion?.nutritionPer100g?.energyKcal ?? 0) * 150) / 100;

    expect(nutrition).toMatchObject({
      perServing: { energyKcal: (210 * 2 + onionKcal) / 2 },
      includedIngredients: 2,
      totalIngredients: 3,
      lines: [
        { status: "counted", weightG: 200 },
        { status: "counted", weightG: 150 },
        { status: "missing", reason: "quantity" },
      ],
    });
  });

  test("generic recipe lines reach full nutrition coverage after catalog fixes", async () => {
    const c = await householdMember("nutrition-generic-lines");
    const lines = [
      "2 Möhre(n)",
      "250 g Nudeln (kurze)",
      "Salz und Pfeffer",
      "1 Zwiebel(n)",
      "1 Lauchstange(n)",
      "1 EL Öl",
      "300 g Hackfleisch, gemischtes",
      "Currypulver",
      "200 g Schlagsahne",
      "125 ml Brühe",
    ];
    const parsedResponse = await c.request("/api/ingredients/parse", {
      method: "POST",
      body: JSON.stringify({ lines }),
    });
    expect(parsedResponse.status).toBe(200);
    const parsed = z
      .array(
        z.object({
          quantity: z.number().nullable(),
          unit: z.string().nullable(),
          note: z.string().nullable(),
          optional: z.boolean(),
          ingredient: z.object({ id: z.uuid() }).nullable(),
        }),
      )
      .parse(await parsedResponse.json());

    const created = await c.request("/api/recipes", {
      method: "POST",
      body: JSON.stringify({
        title: "Curryrahm-Nudeln",
        servings: 4,
        ingredients: parsed.map((line, index) => ({
          rawText: lines[index],
          quantity: line.quantity,
          unit: line.unit,
          note: line.note,
          optional: line.optional,
          ingredientId: line.ingredient?.id ?? null,
        })),
      }),
    });

    expect(created.status).toBe(201);
    const { nutrition } = z
      .object({ nutrition: z.unknown() })
      .parse(await created.json());
    expect(nutrition).toMatchObject({
      includedIngredients: 8,
      totalIngredients: 10,
    });
    const { lines: statuses } = z
      .object({
        lines: z.array(
          z.object({ status: z.string(), reason: z.string().optional() }),
        ),
      })
      .parse(nutrition);
    expect(
      statuses.flatMap((status, position) =>
        status.status === "counted" ? [] : [{ position, ...status }],
      ),
    ).toEqual([
      { position: 2, status: "missing", reason: "quantity" },
      { position: 7, status: "missing", reason: "quantity" },
    ]);
  });

  test("excluded lines stay visible but leave nutrition coverage", async () => {
    const c = await householdMember("nutrition-excluded");
    const own = await create(c, { nutritionPer100g: profile });
    const [salt] = await db
      .select({ id: ingredient.id })
      .from(ingredient)
      .where(eq(ingredient.key, "salt"));
    if (!salt) throw new Error("seed salt missing");
    const response = await c.request("/api/recipes", {
      method: "POST",
      body: JSON.stringify({
        title: "Seasoned fixture",
        servings: 2,
        ingredients: [
          {
            rawText: "200 g fixture",
            quantity: 200,
            unit: "g",
            ingredientId: own.id,
          },
          {
            rawText: "Salz nach Geschmack",
            quantity: null,
            unit: null,
            ingredientId: salt.id,
            excludeFromNutrition: true,
          },
        ],
      }),
    });

    expect(response.status).toBe(201);
    const body = z
      .object({
        nutrition: z.object({
          perServing: z.unknown(),
          includedIngredients: z.number(),
          totalIngredients: z.number(),
          ignoredIngredients: z.number(),
          lines: z.array(z.unknown()),
        }),
        ingredients: z.array(
          z.object({
            rawText: z.string(),
            excludeFromNutrition: z.boolean(),
          }),
        ),
      })
      .parse(await response.json());
    expect(body.nutrition).toMatchObject({
      includedIngredients: 1,
      totalIngredients: 1,
      ignoredIngredients: 1,
      lines: [{ status: "counted", weightG: 200 }, { status: "ignored" }],
    });
    expect(body.ingredients[1]).toEqual({
      rawText: "Salz nach Geschmack",
      excludeFromNutrition: true,
    });
  });

  test("household nutrition cannot overwrite foreign or global ingredients", async () => {
    const owner = await householdMember("nutrition-owner");
    const other = await householdMember("nutrition-other");
    const own = await create(owner, { nutritionPer100g: profile });
    const inserted = await db
      .insert(ingredient)
      .values({
        nameDe: "Global nutrition fixture",
        nameEn: "Global nutrition fixture",
        nutritionPer100g: profile,
        nutritionSource: "global provenance",
      })
      .returning({ id: ingredient.id });
    const [global] = z.tuple([z.object({ id: z.uuid() })]).parse(inserted);

    for (const id of [own.id, global.id]) {
      const update = await other.request(`/api/ingredients/${id}`, {
        method: "PUT",
        body: JSON.stringify({ nameEn: "Overwrite", nutritionPer100g: null }),
      });

      expect(update.status).toBe(404);
      const read = await owner.request(`/api/ingredients/${id}`);
      expect(responseSchema.parse(await read.json())).toMatchObject({
        nutritionPer100g: profile,
        nutritionSource: id === own.id ? null : "global provenance",
      });
    }
  });
});

const recipeSchema = z.object({
  id: z.uuid(),
  ingredients: z.array(
    z.object({ id: z.uuid(), ingredientId: z.uuid().nullable() }),
  ),
  nutrition: z.object({ lines: z.array(z.unknown()) }),
});

async function createUnlinkedRecipe(c: Client) {
  const response = await c.request("/api/recipes", {
    method: "POST",
    body: JSON.stringify({
      title: "Linked later",
      servings: 1,
      ingredients: [{ rawText: "200 g fixture", quantity: 200, unit: "g" }],
    }),
  });
  expect(response.status).toBe(201);
  return recipeSchema.parse(await response.json());
}

describe("fixing nutrition gaps", () => {
  test("linking an unlinked line makes it count", async () => {
    const c = await householdMember("nutrition-link");
    const own = await create(c, { nutritionPer100g: profile });
    const recipe = await createUnlinkedRecipe(c);
    expect(recipe.nutrition.lines).toEqual([
      { status: "missing", reason: "unlinked" },
    ]);
    const [line] = recipe.ingredients;

    const linked = await c.request(
      `/api/recipes/${recipe.id}/ingredients/${line?.id}`,
      { method: "PATCH", body: JSON.stringify({ ingredientId: own.id }) },
    );

    expect(linked.status).toBe(200);
    const body = recipeSchema.parse(await linked.json());
    expect(body.ingredients.map((value) => value.ingredientId)).toEqual([
      own.id,
    ]);
    expect(body.nutrition.lines).toEqual([{ status: "counted", weightG: 200 }]);
  });

  test("a linked ingredient without any data is missing nutrition, not unlinked", async () => {
    const c = await householdMember("nutrition-empty-link");
    const empty = await create(c, {});
    const recipe = await createUnlinkedRecipe(c);

    const linked = await c.request(
      `/api/recipes/${recipe.id}/ingredients/${recipe.ingredients[0]?.id}`,
      { method: "PATCH", body: JSON.stringify({ ingredientId: empty.id }) },
    );

    expect(recipeSchema.parse(await linked.json()).nutrition.lines).toEqual([
      { status: "missing", reason: "nutrition" },
    ]);
  });

  test("a line links only visible ingredients within the own household", async () => {
    const owner = await householdMember("nutrition-link-owner");
    const other = await householdMember("nutrition-link-other");
    const foreign = await create(other, { nutritionPer100g: profile });
    const own = await create(owner, { nutritionPer100g: profile });
    const recipe = await createUnlinkedRecipe(owner);
    const path = `/api/recipes/${recipe.id}/ingredients/${recipe.ingredients[0]?.id}`;

    const foreignIngredient = await owner.request(path, {
      method: "PATCH",
      body: JSON.stringify({ ingredientId: foreign.id }),
    });
    const foreignRecipe = await other.request(path, {
      method: "PATCH",
      body: JSON.stringify({ ingredientId: own.id }),
    });

    expect(foreignIngredient.status).toBe(400);
    expect(foreignRecipe.status).toBe(404);
    const read = await owner.request(`/api/recipes/${recipe.id}`);
    expect(recipeSchema.parse(await read.json()).ingredients[0]).toMatchObject({
      ingredientId: null,
    });
  });

  test("a household copy of a catalog entry is matched before the original", async () => {
    const c = await householdMember("nutrition-copy");
    const [onion] = await db
      .select({
        nameDe: ingredient.nameDe,
        nameEn: ingredient.nameEn,
        synonyms: ingredient.synonyms,
      })
      .from(ingredient)
      .where(eq(ingredient.key, "onion"));
    if (!onion) throw new Error("seed onion missing");
    const copy = await create(c, { ...onion, pieceWeightG: 120 });

    const parsed = await c.request("/api/ingredients/parse", {
      method: "POST",
      body: JSON.stringify({ lines: [`1 ${onion.nameDe}`] }),
    });

    expect(parsed.status).toBe(200);
    expect(await parsed.json()).toMatchObject([
      { ingredient: { id: copy.id } },
    ]);
  });
});
