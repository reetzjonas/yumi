import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Frame, Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { errorMessage } from "@/lib/api-error";
import {
  fitRecipeImage,
  recipeImageFitPreviewUrl,
  recipeImageUrl,
  recipeKeys,
  restoreRecipeImage,
} from "@/lib/recipes";
import { m } from "@/paraglide/messages";

/**
 * Menu action that extends a photo to the views' aspect ratios instead of
 * cropping it (ADR 0020): previews the result, saves it, restores the original.
 */
export function RecipeImageFit({
  recipe,
}: {
  readonly recipe: {
    id: string;
    imageKey: string;
    imageFitted: boolean;
  };
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const done = (message: string) => async () => {
    await queryClient.invalidateQueries({ queryKey: recipeKeys.all });
    sheet.current?.close();
    toast.success(message);
  };
  const apply = useMutation({
    mutationFn: () => fitRecipeImage(recipe.id),
    onSuccess: done(m["recipes.image_fit_saved"]()),
  });
  const restore = useMutation({
    mutationFn: () => restoreRecipeImage(recipe.id),
    onSuccess: done(m["recipes.image_fit_restored"]()),
  });
  const error = apply.error ?? restore.error;
  return (
    <>
      <Button
        variant="ghost"
        aria-haspopup="dialog"
        onClick={() => {
          apply.reset();
          restore.reset();
          setOpen(true);
          sheet.current?.showModal();
        }}
      >
        <Frame size={20} aria-hidden="true" />
        {m["recipes.image_fit"]()}
      </Button>
      <Sheet
        ref={sheet}
        title={m["recipes.image_fit"]()}
        onClose={() => setOpen(false)}
      >
        <div className="recipe-image-fit">
          <p>
            {recipe.imageFitted
              ? m["recipes.image_fit_fitted_hint"]()
              : m["recipes.image_fit_hint"]()}
          </p>
          {open && (
            <img
              src={
                recipe.imageFitted
                  ? recipeImageUrl(recipe.id, recipe.imageKey, "full")
                  : recipeImageFitPreviewUrl(recipe.id)
              }
              alt={m["recipes.image_fit_preview_alt"]()}
            />
          )}
          {error && (
            <p className="form-error" role="alert">
              {errorMessage(error)}
            </p>
          )}
          {recipe.imageFitted ? (
            <Button
              variant="outline"
              disabled={restore.isPending}
              onClick={() => restore.mutate()}
            >
              <Undo2 size={20} aria-hidden="true" />
              {m["recipes.image_fit_restore"]()}
            </Button>
          ) : (
            <Button disabled={apply.isPending} onClick={() => apply.mutate()}>
              {m["recipes.image_fit_apply"]()}
            </Button>
          )}
        </div>
      </Sheet>
    </>
  );
}
