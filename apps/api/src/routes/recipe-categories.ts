import { recipe, recipeCategory } from "@yumi/db/schema";
import {
  recipeCategoryAssignmentsSchema,
  recipeCategoryCreateSchema,
  recipeCategoryUpdateSchema,
} from "@yumi/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { validator } from "hono/validator";
import { z } from "zod";
import { ai } from "../ai";
import { type HouseholdEnv, requireAuth, requireHousehold } from "../context";
import { db } from "../db";
import {
  assertCategoriesOwned,
  categoryColumns,
  createCategory,
  householdCategories,
  suggestCategories,
} from "../recipe-categories";

export const recipeCategories = new Hono<HouseholdEnv>()
  .use(requireAuth, requireHousehold)
  .get("/", async (c) =>
    c.json(await householdCategories(db, c.get("householdId"))),
  )
  .post(
    "/",
    validator("json", (value) => recipeCategoryCreateSchema.parse(value)),
    async (c) => {
      const householdId = c.get("householdId");
      return c.json(
        await createCategory(db, householdId, c.req.valid("json")),
        201,
      );
    },
  )
  .patch(
    "/:id",
    validator("json", (value) => recipeCategoryUpdateSchema.parse(value)),
    async (c) => {
      const id = z.uuid().parse(c.req.param("id"));
      const householdId = c.get("householdId");
      const patch = c.req.valid("json");
      const [existing] = await db
        .select({ key: recipeCategory.key })
        .from(recipeCategory)
        .where(
          and(
            eq(recipeCategory.id, id),
            eq(recipeCategory.householdId, householdId),
          ),
        );
      if (!existing) throw new HTTPException(404, { message: "not_found" });
      // A custom category has no default name to fall back to.
      if (existing.key === null && patch.name === null)
        throw new HTTPException(400, { message: "invalid_category" });
      const [row] = await db
        .update(recipeCategory)
        .set(patch)
        .where(eq(recipeCategory.id, id))
        .returning(categoryColumns);
      return c.json(row);
    },
  )
  .post(
    "/assignments",
    validator("json", (value) => recipeCategoryAssignmentsSchema.parse(value)),
    async (c) => {
      const householdId = c.get("householdId");
      const { assignments } = c.req.valid("json");
      await assertCategoriesOwned(
        householdId,
        assignments.map((entry) => entry.categoryId),
      );
      const byCategory = new Map<string | null, string[]>();
      for (const { recipeId, categoryId } of assignments)
        byCategory.set(categoryId, [
          ...(byCategory.get(categoryId) ?? []),
          recipeId,
        ]);
      await db.transaction(async (tx) => {
        // Filing a recipe is not recipe content: updatedAt (library order) stays.
        for (const [categoryId, recipeIds] of byCategory)
          await tx
            .update(recipe)
            .set({ categoryId, updatedAt: sql`${recipe.updatedAt}` })
            .where(
              and(
                inArray(recipe.id, recipeIds),
                eq(recipe.householdId, householdId),
              ),
            );
      });
      return c.body(null, 204);
    },
  )
  .post("/suggestions", async (c) => {
    const result = await suggestCategories(c.get("householdId"), ai);
    if (result.status === "unavailable")
      throw new HTTPException(503, { message: "categorize_unavailable" });
    if (result.status === "failed")
      throw new HTTPException(422, { message: "categorize_failed" });
    return c.json({ suggestions: result.suggestions });
  });
