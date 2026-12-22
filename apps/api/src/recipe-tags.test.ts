import { expect, test } from "bun:test";
import { z } from "zod";
import { type Client, householdMember } from "./test/client";

const tagsSchema = z.array(z.object({ tag: z.string(), count: z.number() }));
const listSchema = z.array(
  z.object({ id: z.uuid(), tags: z.array(z.string()) }),
);

function send(c: Client, method: string, path: string, body?: unknown) {
  return c.request(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function createRecipe(c: Client, title: string, tags: string[]) {
  const response = await send(c, "POST", "/api/recipes", { title, tags });
  expect(response.status).toBe(201);
  return z
    .object({ id: z.uuid(), tags: z.array(z.string()) })
    .parse(await response.json());
}

const tags = async (c: Client) =>
  tagsSchema.parse(await (await send(c, "GET", "/api/recipes/tags")).json());
const list = async (c: Client) =>
  listSchema.parse(await (await send(c, "GET", "/api/recipes")).json());

test("tags keep the household's spelling and count their recipes", async () => {
  const c = await householdMember("tags-spelling");
  await createRecipe(c, "Bohnen", ["Vegetarisch", "schnell"]);
  const second = await createRecipe(c, "Döner", ["vegetarisch", "VEGETARISCH"]);

  expect(second.tags).toEqual(["Vegetarisch"]);
  expect(await tags(c)).toEqual([
    { tag: "schnell", count: 1 },
    { tag: "Vegetarisch", count: 2 },
  ]);
});

test("renaming merges into an existing tag, deleting ignores case, and library order stays", async () => {
  const c = await householdMember("tags-manage");
  const other = await householdMember("tags-manage-other");
  await createRecipe(c, "Bohnen", ["Vegetarisch", "schnell"]);
  await createRecipe(c, "Döner", ["Veggie"]);
  await createRecipe(other, "Fremd", ["Veggie"]);
  const before = (await list(c)).map((item) => item.id);

  const renamed = await send(c, "PATCH", "/api/recipes/tags", {
    from: "Veggie",
    to: "vegetarisch",
  });
  const deleted = await send(c, "DELETE", "/api/recipes/tags", {
    tag: "SCHNELL",
  });

  expect(renamed.status).toBe(204);
  expect(deleted.status).toBe(204);
  expect(await tags(c)).toEqual([{ tag: "vegetarisch", count: 2 }]);
  expect((await list(c)).map((item) => item.id)).toEqual(before);
  expect(await tags(other)).toEqual([{ tag: "Veggie", count: 1 }]);
  expect(
    (await send(c, "PATCH", "/api/recipes/tags", { from: "", to: "x" })).status,
  ).toBe(400);
});
