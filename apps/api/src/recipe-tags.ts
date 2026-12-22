import { recipe } from "@yumi/db/schema";
import { uniqueTags } from "@yumi/shared";
import { and, eq, sql } from "drizzle-orm";
import { db } from "./db";

const sameTag = (a: string, b: string) =>
  a.toLocaleLowerCase("de") === b.toLocaleLowerCase("de");

export async function householdTags(householdId: string) {
  const rows = await db.execute<{ tag: string; count: number }>(
    sql`select tag, count(*)::int as count
        from ${recipe}, unnest(${recipe.tags}) as tag
        where ${recipe.householdId} = ${householdId}
        group by tag
        order by lower(tag), tag`,
  );
  return rows.map(({ tag, count }) => ({ tag, count }));
}

/**
 * A tag typed in another case than an existing one takes the household's
 * spelling, so "vegetarisch" joins "Vegetarisch" instead of forking it.
 */
export async function withHouseholdSpelling(
  householdId: string,
  tags: readonly string[],
) {
  if (tags.length === 0) return [];
  const known = await householdTags(householdId);
  return inSpellingOf(
    known.map((row) => row.tag),
    tags,
  );
}

export function inSpellingOf(
  known: readonly string[],
  tags: readonly string[],
) {
  return uniqueTags(
    tags.map((tag) => known.find((other) => sameTag(other, tag)) ?? tag),
  );
}

async function rewriteTags(
  householdId: string,
  matches: readonly string[],
  rewrite: (tags: readonly string[]) => string[],
) {
  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: recipe.id, tags: recipe.tags })
      .from(recipe)
      .where(
        and(
          eq(recipe.householdId, householdId),
          sql`exists (select 1 from unnest(${recipe.tags}) as tag
                where lower(tag) in ${matches.map((tag) => tag.toLocaleLowerCase("de"))})`,
        ),
      );
    // Tag upkeep is not recipe content: updatedAt (library order) stays.
    for (const row of rows)
      await tx
        .update(recipe)
        .set({ tags: rewrite(row.tags), updatedAt: sql`${recipe.updatedAt}` })
        .where(eq(recipe.id, row.id));
  });
}

/**
 * Renames `from` to `to` in every recipe. When `to` already exists (in any
 * case) the two merge under the new spelling.
 */
export function renameTag(householdId: string, from: string, to: string) {
  return rewriteTags(householdId, [from, to], (tags) =>
    uniqueTags(
      tags.map((tag) => (sameTag(tag, from) || sameTag(tag, to) ? to : tag)),
    ),
  );
}

export function deleteTag(householdId: string, tag: string) {
  return rewriteTags(householdId, [tag], (tags) =>
    tags.filter((other) => !sameTag(other, tag)),
  );
}
