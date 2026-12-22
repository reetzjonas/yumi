import { type NutritionLineStatus, unitSchema } from "@yumi/shared";
import { Info } from "lucide-react";
import { useRef } from "react";
import { NutritionFix } from "@/components/recipes/nutrition-fix";
import type { RecipeLine } from "@/components/recipes/nutrition-link";
import { useAiCapabilities } from "@/components/recipes/recipe-optimize";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { formatNumber } from "@/lib/i18n";
import { type RecipeDetail, unitLabel } from "@/lib/recipes";
import { useMe } from "@/lib/session";
import { m } from "@/paraglide/messages";

function statusText(status: NutritionLineStatus, line: RecipeLine) {
  switch (status.status) {
    case "counted":
      return m["recipes.coverage_counted"]({
        grams: formatNumber(status.weightG, { maximumFractionDigits: 0 }),
      });
    case "ignored":
      return m["recipes.coverage_ignored"]();
    case "missing":
      switch (status.reason) {
        case "quantity":
          return m["recipes.coverage_quantity"]();
        case "unlinked":
          return m["recipes.coverage_unlinked"]();
        case "nutrition":
          return m["recipes.coverage_nutrition"]();
        case "conversion":
          return m["recipes.coverage_conversion"]({
            unit: unitLabel(unitSchema.safeParse(line.unit).data ?? "pcs"),
          });
        default:
          return status.reason satisfies never;
      }
    default:
      return status satisfies never;
  }
}

export function NutritionCoverage({
  recipe,
  nutrition,
}: {
  recipe: RecipeDetail;
  nutrition: NonNullable<RecipeDetail["nutrition"]>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const aiAvailable =
    useAiCapabilities(useMe()?.activeHouseholdId)?.ingredientSuggest ?? false;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="nutrition-info"
        aria-label={m["recipes.coverage_open"]()}
        onClick={() => dialog.current?.showModal()}
      >
        <Info size={20} aria-hidden="true" />
      </Button>
      <Sheet
        ref={dialog}
        title={m["recipes.coverage_title"]()}
        meta={m["recipes.nutrition_coverage"]({
          included: nutrition.includedIngredients,
          total: nutrition.totalIngredients,
        })}
      >
        <ul className="list-rows nutrition-lines">
          {recipe.ingredients.map((line, index) => {
            const status = nutrition.lines[index];
            if (!status) return null;
            return (
              <li key={line.id} className="nutrition-line">
                <div className="row-main">
                  <span>{line.rawText}</span>
                  <span
                    className="row-detail"
                    data-status={
                      status.status === "missing" ? "missing" : undefined
                    }
                  >
                    {statusText(status, line)}
                  </span>
                </div>
                {status.status === "missing" && (
                  <NutritionFix
                    recipeId={recipe.id}
                    line={line}
                    reason={status.reason}
                    aiAvailable={aiAvailable}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}
