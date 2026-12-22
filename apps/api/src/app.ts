import type { Health } from "@yumi/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { ZodError } from "zod";
import { auth } from "./auth";
import { type AppEnv, loadSession } from "./context";
import { env } from "./env";
import { householdTransfer } from "./routes/household-transfer";
import { ingredients } from "./routes/ingredients";
import { householdInvites, invites } from "./routes/invites";
import { leftovers } from "./routes/leftovers";
import { me } from "./routes/me";
import { pantry } from "./routes/pantry";
import { push } from "./routes/push";
import { queue } from "./routes/queue";
import { queueShopping } from "./routes/queue-shopping";
import { recipeCategories } from "./routes/recipe-categories";
import { recipeImport } from "./routes/recipe-import";
import { publicRecipes, recipeShares } from "./routes/recipe-sharing";
import { recipes } from "./routes/recipes";
import { recurring } from "./routes/recurring";
import { shopping } from "./routes/shopping";
import { listStore, stores } from "./routes/stores";

const api = new Hono<AppEnv>()
  .on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw))
  .get("/health", (c) =>
    c.json<Health>({ status: "ok", version: env.APP_VERSION }),
  )
  .use(loadSession)
  .route("/me", me)
  .route("/household-transfer", householdTransfer)
  .route("/household/invites", householdInvites)
  .route("/invites", invites)
  .route("/ingredients", ingredients)
  .route("/recipe-categories", recipeCategories)
  .route("/recipes", recipeImport)
  .route("/recipes", recipes)
  .route("/recipes", recipeShares)
  .route("/recipe-shares", publicRecipes)
  .route("/pantry", pantry)
  .route("/leftovers", leftovers)
  .route("/queue", queue)
  .route("/queue", queueShopping)
  .route("/shopping", shopping)
  .route("/shopping", listStore)
  .route("/shopping", recurring)
  .route("/stores", stores)
  .route("/push", push);

export const app = new Hono()
  .use(process.env.NODE_ENV === "test" ? (_c, next) => next() : logger())
  .route("/api", api)
  .onError((err, c) => {
    if (err instanceof HTTPException)
      return c.json({ error: err.message }, err.status);
    if (err instanceof ZodError)
      return c.json({ error: "invalid_input", issues: err.issues }, 400);
    console.error(err);
    return c.json({ error: "internal_error" }, 500);
  });

export type AppType = typeof app;
