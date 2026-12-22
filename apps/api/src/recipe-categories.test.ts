import { expect, onTestFinished, spyOn, test } from "bun:test";
import { recipe, recipeCategory } from "@yumi/db/schema";
import { DEFAULT_RECIPE_CATEGORIES } from "@yumi/shared";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { ai, createAi } from "./ai";
import { aiServer, completion } from "./ai/test-server";
import { db } from "./db";
import { exported, household, request } from "./household-transfer/test-app";
import { type Client, householdMember } from "./test/client";
import { createShare, idSchema } from "./test/sharing";

const categoriesSchema = z.array(
  z.object({
    id: z.uuid(),
    key: z.string().nullable(),
    name: z.string().nullable(),
    icon: z.string().nullable(),
    hidden: z.boolean(),
  }),
);

function send(c: Client, method: string, path: string, body?: unknown) {
  return c.request(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function categories(c: Client) {
  return categoriesSchema.parse(
    await (await send(c, "GET", "/api/recipe-categories")).json(),
  );
}

async function categoryId(c: Client, key: string) {
  const found = (await categories(c)).find((category) => category.key === key);
  if (!found) throw new Error(`default category ${key} missing`);
  return found.id;
}

async function createRecipe(c: Client, title: string, categoryId?: string) {
  const response = await send(c, "POST", "/api/recipes", {
    title,
    categoryId: categoryId ?? null,
  });
  expect(response.status).toBe(201);
  return z
    .object({ id: z.uuid(), categoryId: z.uuid().nullable() })
    .parse(await response.json());
}

function assign(
  c: Client,
  assignments: { recipeId: string; categoryId: string | null }[],
) {
  return send(c, "POST", "/api/recipe-categories/assignments", {
    assignments,
  });
}

test("a household starts with the curated defaults, created once", async () => {
  const c = await householdMember("categories-defaults");

  const first = await categories(c);
  const second = await categories(c);

  expect(first.map((category) => category.key)).toEqual(
    DEFAULT_RECIPE_CATEGORIES.map((category) => category.key),
  );
  expect(first.every((category) => category.name === null)).toBe(true);
  expect(second).toEqual(first);
});

test("a later default joins an existing household in code order and keeps its edits", async () => {
  const c = await householdMember("categories-later-default");
  const before = await categories(c);
  const added = ["vegetarian", "vegan", "savory-bakes"];
  const removed = before.filter((row) => added.includes(row.key ?? ""));
  await db.delete(recipeCategory).where(
    inArray(
      recipeCategory.id,
      removed.map((row) => row.id),
    ),
  );
  const older = before.filter((row) => !added.includes(row.key ?? ""));
  for (const [index, row] of older.entries())
    await db
      .update(recipeCategory)
      .set({
        position: index * 10,
        name: row.key === "soups" ? "Löffelfutter" : null,
      })
      .where(eq(recipeCategory.id, row.id));

  const after = await categories(c);

  expect(after.map((category) => category.key)).toEqual(
    DEFAULT_RECIPE_CATEGORIES.map((category) => category.key),
  );
  expect(after.find((category) => category.key === "soups")?.name).toBe(
    "Löffelfutter",
  );
});

test("categories can be added, renamed, hidden and reset, only inside the household", async () => {
  const c = await householdMember("categories-manage");
  const other = await householdMember("categories-other");
  const soups = await categoryId(c, "soups");

  const created = await send(c, "POST", "/api/recipe-categories", {
    name: "  Sonntagsbraten ",
    icon: null,
  });
  const custom = categoriesSchema.element.parse(await created.json());
  const renamed = await send(c, "PATCH", `/api/recipe-categories/${soups}`, {
    name: "Löffelfutter",
    hidden: true,
  });
  const reset = await send(c, "PATCH", `/api/recipe-categories/${soups}`, {
    name: null,
  });
  const unnamed = await send(
    c,
    "PATCH",
    `/api/recipe-categories/${custom.id}`,
    {
      name: null,
    },
  );
  const foreign = await send(
    other,
    "PATCH",
    `/api/recipe-categories/${soups}`,
    {
      hidden: false,
    },
  );

  expect(created.status).toBe(201);
  expect(custom).toMatchObject({ key: null, name: "Sonntagsbraten" });
  expect(categoriesSchema.element.parse(await renamed.json())).toMatchObject({
    name: "Löffelfutter",
    hidden: true,
  });
  expect(categoriesSchema.element.parse(await reset.json()).name).toBeNull();
  expect(unnamed.status).toBe(400);
  expect(foreign.status).toBe(404);
  expect((await categories(c)).at(-1)?.id).toBe(custom.id);
});

test("a recipe keeps one optional category of its own household", async () => {
  const c = await householdMember("categories-recipe");
  const other = await householdMember("categories-recipe-other");
  const pasta = await categoryId(c, "pasta");

  const filed = await createRecipe(c, "Penne", pasta);
  const loose = await createRecipe(c, "Rätselgericht");
  const foreign = await send(other, "POST", "/api/recipes", {
    title: "Fremd",
    categoryId: pasta,
  });
  const list = z
    .array(z.object({ id: z.uuid(), categoryId: z.uuid().nullable() }))
    .parse(await (await send(c, "GET", "/api/recipes")).json());

  expect(filed.categoryId).toBe(pasta);
  expect(loose.categoryId).toBeNull();
  expect(foreign.status).toBe(400);
  expect(list.find((row) => row.id === filed.id)?.categoryId).toBe(pasta);
});

test("bulk assignment files and clears recipes without changing their order", async () => {
  const c = await householdMember("categories-bulk");
  const other = await householdMember("categories-bulk-other");
  const salads = await categoryId(c, "salads");
  const first = await createRecipe(c, "Gurkensalat");
  const second = await createRecipe(c, "Nudelsalat", salads);
  const [before] = await db
    .select({ updatedAt: recipe.updatedAt })
    .from(recipe)
    .where(eq(recipe.id, first.id));

  const filed = await assign(c, [{ recipeId: first.id, categoryId: salads }]);
  const cleared = await assign(c, [{ recipeId: second.id, categoryId: null }]);
  const foreign = await assign(other, [
    { recipeId: first.id, categoryId: await categoryId(other, "salads") },
  ]);
  const stolen = await assign(other, [
    { recipeId: second.id, categoryId: salads },
  ]);

  const rows = await db
    .select({
      id: recipe.id,
      categoryId: recipe.categoryId,
      updatedAt: recipe.updatedAt,
    })
    .from(recipe)
    .where(eq(recipe.id, first.id));
  expect([filed.status, cleared.status, foreign.status, stolen.status]).toEqual(
    [204, 204, 204, 400],
  );
  expect(rows[0]?.categoryId).toBe(salads);
  expect(rows[0]?.updatedAt).toEqual(before?.updatedAt);
  const [second_] = await db
    .select({ categoryId: recipe.categoryId })
    .from(recipe)
    .where(eq(recipe.id, second.id));
  expect(second_?.categoryId).toBeNull();
});

function configureAi(client: typeof ai) {
  const capability = spyOn(ai, "capability").mockImplementation(
    client.capability,
  );
  const generate = spyOn(ai, "generateStructured").mockImplementation(
    client.generateStructured,
  );
  onTestFinished(() => {
    capability.mockRestore();
    generate.mockRestore();
  });
}

test("AI proposals cover uncategorized recipes and save nothing", async () => {
  const c = await householdMember("categories-ai");
  const pasta = await categoryId(c, "pasta");
  const soup = await createRecipe(c, "Kartoffelsuppe");
  const penne = await createRecipe(c, "Penne");
  const riddle = await createRecipe(c, "Rätselgericht");
  await createRecipe(c, "Schon sortiert", pasta);
  // Titles sort Kartoffelsuppe, Penne, Rätselgericht; categories follow the curated order.
  const server = aiServer("ollama", ({ model }) =>
    completion(
      "ollama",
      model,
      JSON.stringify({
        suggestions: [
          { recipe: 0, category: 2 },
          { recipe: 1, category: 3 },
          { recipe: 2, category: null },
        ],
      }),
    ),
  );
  configureAi(server.client);

  const capabilities = await send(c, "GET", "/api/recipes/import/capabilities");
  const response = await send(c, "POST", "/api/recipe-categories/suggestions");

  expect(await capabilities.json()).toMatchObject({ categorize: true });
  expect(response.status).toBe(200);
  const { suggestions } = z
    .object({
      suggestions: z.array(
        z.object({
          recipeId: z.uuid(),
          title: z.string(),
          categoryId: z.uuid().nullable(),
        }),
      ),
    })
    .parse(await response.json());
  expect(
    suggestions.map(({ recipeId, categoryId }) => [recipeId, categoryId]),
  ).toEqual([
    [soup.id, await categoryId(c, "soups")],
    [penne.id, pasta],
    [riddle.id, null],
  ]);
  const [stored] = await db
    .select({ categoryId: recipe.categoryId })
    .from(recipe)
    .where(eq(recipe.id, soup.id));
  expect(stored?.categoryId).toBeNull();
});

test("unavailable AI answers 503 without contacting a provider", async () => {
  const c = await householdMember("categories-no-ai");
  const server = aiServer();
  configureAi(createAi({ ...server.config, enabled: false }));

  const response = await send(c, "POST", "/api/recipe-categories/suggestions");

  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "categorize_unavailable" });
  expect(server.requests()).toBe(0);
});

test("copying a shared recipe maps its category onto the destination household", async () => {
  const owner = await householdMember("categories-share-owner");
  const destination = await householdMember("categories-share-copy");
  const custom = categoriesSchema.element.parse(
    await (
      await send(owner, "POST", "/api/recipe-categories", {
        name: "Sonntagsbraten",
        icon: null,
      })
    ).json(),
  );
  const soups = await createRecipe(
    owner,
    "Teilsuppe",
    await categoryId(owner, "soups"),
  );
  const roast = await createRecipe(owner, "Braten", custom.id);

  const copies: { categoryId: string | null }[] = [];
  for (const source of [soups, roast]) {
    const link = await createShare(owner, source.id);
    const response = await send(
      destination,
      "POST",
      `/api/recipe-shares/${link.token}/copy`,
    );
    const { id } = idSchema.parse(await response.json());
    copies.push(
      z
        .object({ categoryId: z.uuid().nullable() })
        .parse(
          await (await send(destination, "GET", `/api/recipes/${id}`)).json(),
        ),
    );
  }

  const mine = await categories(destination);
  expect(copies[0]?.categoryId).toBe(await categoryId(destination, "soups"));
  expect(
    mine.find((category) => category.id === copies[1]?.categoryId),
  ).toMatchObject({
    key: null,
    name: "Sonntagsbraten",
  });
});

test("household transfer keeps recipe categories, merging by key and name", async () => {
  const source = await household("categories-transfer");
  const target = await household("categories-transfer-target");
  const custom = categoriesSchema.element.parse(
    await (
      await send(source.c, "POST", "/api/recipe-categories", {
        name: "Sonntagsbraten",
        icon: null,
      })
    ).json(),
  );
  await createRecipe(
    source.c,
    "Gulaschsuppe",
    await categoryId(source.c, "soups"),
  );
  await createRecipe(source.c, "Braten", custom.id);
  await createRecipe(source.c, "Ohne");
  const archive = await exported(source.c);

  const response = await request(target.c, "import", archive);

  expect(response.status).toBe(201);
  expect(archive.recipeCategories.map((category) => category.key)).toContain(
    "soups",
  );
  const mine = await categories(target.c);
  const rows = await db
    .select({ title: recipe.title, categoryId: recipe.categoryId })
    .from(recipe)
    .where(eq(recipe.householdId, target.id));
  const category = (title: string) =>
    mine.find(
      (item) => item.id === rows.find((row) => row.title === title)?.categoryId,
    );
  expect(category("Gulaschsuppe")?.key).toBe("soups");
  expect(category("Braten")).toMatchObject({
    key: null,
    name: "Sonntagsbraten",
  });
  expect(category("Ohne")).toBeUndefined();
  expect(mine.filter((item) => item.name === "Sonntagsbraten")).toHaveLength(1);
});
