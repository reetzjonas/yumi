import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Field, FormError } from "@/components/auth-layout";
import { CreateIngredient } from "@/components/ingredients/create-ingredient";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ensureOk, errorMessage } from "@/lib/api-error";
import { ingredientName, type RecipeDetail } from "@/lib/recipes";
import { useMe } from "@/lib/session";
import { m } from "@/paraglide/messages";

export type RecipeLine = RecipeDetail["ingredients"][number];

/** Reloads the recipe, and with it the nutrition totals. */
export function useRefreshRecipe(recipeId: string) {
  const queryClient = useQueryClient();
  const householdId = useMe()?.activeHouseholdId;
  return () =>
    queryClient.invalidateQueries({
      queryKey: ["recipes", householdId, "detail", recipeId],
    });
}

export function useLinkLine(recipeId: string, lineId: string) {
  const refresh = useRefreshRecipe(recipeId);
  return useMutation({
    mutationFn: async (ingredientId: string) =>
      ensureOk(
        await api.recipes[":id"].ingredients[":lineId"].$patch({
          param: { id: recipeId, lineId },
          json: { ingredientId },
        }),
      ),
    onSuccess: refresh,
  });
}

/** Links a line to a catalog or household ingredient, or creates a new one. */
export function LinkLine({
  recipeId,
  line,
}: {
  recipeId: string;
  line: RecipeLine;
}) {
  const id = useId();
  const householdId = useMe()?.activeHouseholdId;
  const [q, setQ] = useState("");
  const query = q.trim();
  const link = useLinkLine(recipeId, line.id);
  const matches = useQuery({
    queryKey: ["ingredients", householdId, "search", query],
    enabled: query.length > 0,
    queryFn: async () =>
      (
        await ensureOk(
          await api.ingredients.$get({ query: { q: query, limit: "6" } }),
        )
      ).json(),
  });
  return (
    <div className="nutrition-fix-body">
      <Field
        id={`${id}-search`}
        name="q"
        type="search"
        label={m["recipes.coverage_link_search"]()}
        value={q}
        onChange={(event) => setQ(event.target.value)}
      />
      {matches.data && matches.data.length === 0 && (
        <p className="row-detail">{m["recipes.coverage_link_none"]()}</p>
      )}
      <ul className="list-rows">
        {matches.data?.map((match) => (
          <li key={match.id}>
            <Button
              type="button"
              variant="ghost"
              className="list-row"
              disabled={link.isPending}
              onClick={() => link.mutate(match.id)}
            >
              {ingredientName(match)}
            </Button>
          </li>
        ))}
      </ul>
      <FormError message={link.isError ? errorMessage(link.error) : null} />
      <CreateIngredient
        name={query || line.rawText}
        disabled={link.isPending}
        onCreated={(created) => link.mutate(created.id)}
      />
    </div>
  );
}
