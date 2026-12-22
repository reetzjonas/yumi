import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ingredientInputSchema,
  ingredientWeightG,
  type NutritionGap,
  nutritionValuesSchema,
  type Unit,
  unitSchema,
  weightFactorForUnit,
} from "@yumi/shared";
import { Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { Field, FormError } from "@/components/auth-layout";
import type { IngredientDraft } from "@/components/ingredients/create-ingredient";
import {
  LinkLine,
  type RecipeLine,
  useLinkLine,
  useRefreshRecipe,
} from "@/components/recipes/nutrition-link";
import { NUTRIENTS } from "@/components/recipes/recipe-nutrition";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ensureOk, errorMessage } from "@/lib/api-error";
import { ingredientName, unitLabel } from "@/lib/recipes";
import { useMe } from "@/lib/session";
import { m } from "@/paraglide/messages";

type IngredientInput = Parameters<typeof api.ingredients.$post>[0]["json"];

/** Opens the fix that fits why a line is not counted. */
export function NutritionFix({
  recipeId,
  line,
  reason,
  aiAvailable,
}: {
  recipeId: string;
  line: RecipeLine;
  reason: NutritionGap;
  aiAvailable: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="nutrition-fix"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{m["recipes.coverage_fix"]()}</summary>
      {open &&
        (reason === "quantity" ? (
          <p className="row-detail">{m["recipes.coverage_quantity_hint"]()}</p>
        ) : line.ingredientId ? (
          <FixIngredient
            recipeId={recipeId}
            line={line}
            ingredientId={line.ingredientId}
            reason={reason}
            aiAvailable={aiAvailable}
          />
        ) : (
          <LinkLine recipeId={recipeId} line={line} />
        ))}
    </details>
  );
}

function gramsPerUnit(
  factors: Parameters<typeof ingredientWeightG>[2],
  unit: Unit,
) {
  const grams = ingredientWeightG(1, unit, factors);
  return grams === null ? "" : String(Math.round(grams * 10) / 10);
}

function FixIngredient({
  recipeId,
  line,
  ingredientId,
  reason,
  aiAvailable,
}: {
  recipeId: string;
  line: RecipeLine;
  ingredientId: string;
  reason: NutritionGap;
  aiAvailable: boolean;
}) {
  const id = useId();
  const householdId = useMe()?.activeHouseholdId;
  const lineUnit = unitSchema.safeParse(line.unit).data ?? null;
  const unit = lineUnit ?? "pcs";
  const name = line.ingredient ? ingredientName(line.ingredient) : line.rawText;
  const [suggestion, setSuggestion] = useState<IngredientDraft | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useRefreshRecipe(recipeId);
  const link = useLinkLine(recipeId, line.id);
  const queryClient = useQueryClient();
  const detailKey = ["ingredients", householdId, "detail", ingredientId];
  const current = useQuery({
    queryKey: detailKey,
    queryFn: async () =>
      (
        await ensureOk(
          await api.ingredients[":id{[0-9a-f-]{36}}"].$get({
            param: { id: ingredientId },
          }),
        )
      ).json(),
  });
  const suggest = useMutation({
    mutationFn: async () =>
      (
        await ensureOk(
          await api.ingredients.suggest.$post({
            json: { name, unit: lineUnit },
          }),
        )
      ).json(),
    onSuccess: (result) => {
      setSuggestion(result.method === "ai" ? result.draft : null);
      setRevision((value) => value + 1);
    },
  });
  const save = useMutation({
    mutationFn: async (input: IngredientInput) => {
      if (current.data?.householdId) {
        await ensureOk(
          await api.ingredients[":id{[0-9a-f-]{36}}"].$put({
            param: { id: ingredientId },
            json: input,
          }),
        );
        await queryClient.invalidateQueries({ queryKey: detailKey });
        return refresh();
      }
      const copy = await (
        await ensureOk(await api.ingredients.$post({ json: input }))
      ).json();
      return link.mutateAsync(copy.id);
    },
  });
  const row = current.data;
  if (!row) {
    return (
      <p role="status" className="row-detail">
        {current.isError
          ? errorMessage(current.error)
          : m["recipes.coverage_loading"]()}
      </p>
    );
  }
  const base = {
    nameDe: row.nameDe,
    nameEn: row.nameEn,
    synonyms: row.synonyms,
    categoryId: row.categoryId,
    defaultUnit: row.defaultUnit,
    densityGPerMl: row.densityGPerMl,
    pieceWeightG: row.pieceWeightG,
    nutritionPer100g: row.nutritionPer100g,
    packSizes: row.packSizes,
    icon: row.icon,
  };
  const proposal = suggestion ?? row;
  const conversion = reason === "conversion";
  return (
    <form
      className="nutrition-fix-body"
      aria-busy={save.isPending}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        if (conversion) {
          const factor = weightFactorForUnit(unit, Number(data.get("grams")));
          save.mutate(
            ingredientInputSchema.parse({
              ...base,
              densityGPerMl: factor.densityGPerMl ?? base.densityGPerMl,
              pieceWeightG: factor.pieceWeightG ?? base.pieceWeightG,
              packSizes: factor.packSize
                ? [factor.packSize, ...base.packSizes]
                : base.packSizes,
            }),
          );
          return;
        }
        save.mutate(
          ingredientInputSchema.parse({
            ...base,
            nutritionPer100g: nutritionValuesSchema.parse(
              Object.fromEntries(
                NUTRIENTS.map(([key]) => [key, Number(data.get(key))]),
              ),
            ),
          }),
        );
      }}
    >
      <p className="row-detail">
        {row.householdId
          ? m["recipes.coverage_household_hint"]({ name })
          : m["recipes.coverage_catalog_hint"]({ name })}
      </p>
      {aiAvailable && (
        <Button
          type="button"
          variant="secondary"
          disabled={suggest.isPending || save.isPending}
          onClick={() => suggest.mutate()}
        >
          <Sparkles size={18} aria-hidden="true" />
          {m["recipes.coverage_ai"]()}
        </Button>
      )}
      {suggest.isPending && (
        <p role="status">{m["ingredients.suggesting"]()}</p>
      )}
      {suggest.data && !suggest.isPending && (
        <p role="status" className="row-detail">
          {suggestion
            ? m["recipes.coverage_ai_hint"]()
            : m["recipes.coverage_ai_unavailable"]()}
        </p>
      )}
      <FormError
        message={suggest.isError ? errorMessage(suggest.error) : null}
      />
      <fieldset
        key={revision}
        disabled={save.isPending}
        className="ingredient-draft-fields"
      >
        {conversion ? (
          <Field
            id={`${id}-grams`}
            name="grams"
            type="number"
            label={m["recipes.coverage_grams_per_unit"]({
              unit: unitLabel(unit),
            })}
            min="0.001"
            max="100000"
            step="any"
            required
            defaultValue={gramsPerUnit(proposal, unit)}
          />
        ) : (
          NUTRIENTS.map(([key, label, nutrientUnit]) => (
            <Field
              key={key}
              id={`${id}-${key}`}
              name={key}
              type="number"
              label={`${label()} (${nutrientUnit}) ${m["recipes.coverage_per_100g"]()}`}
              min="0"
              max={key === "energyKcal" ? "1000" : "100"}
              step="any"
              required
              defaultValue={proposal.nutritionPer100g?.[key] ?? ""}
            />
          ))
        )}
      </fieldset>
      <FormError message={save.isError ? errorMessage(save.error) : null} />
      <Button disabled={save.isPending}>
        {save.isPending
          ? m["ingredients.saving"]()
          : m["recipes.coverage_save"]()}
      </Button>
    </form>
  );
}
