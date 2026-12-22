import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Frame, RefreshCw, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { errorMessage } from "@/lib/api-error";
import {
  fitRecipeImage,
  previewRecipeImageFit,
  recipeImageUrl,
  recipeKeys,
  restoreRecipeImage,
} from "@/lib/recipes";
import { m } from "@/paraglide/messages";

/**
 * Menu action that extends a photo to the views' aspect ratios instead of
 * cropping it (ADR 0020): previews the result, saves exactly that preview,
 * restores the original.
 */
function useObjectUrl(blob: Blob | undefined) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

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
  const preview = useMutation({
    mutationFn: () => previewRecipeImageFit(recipe.id),
  });
  const previewUrl = useObjectUrl(preview.data?.canvas);
  const done = (message: string) => async () => {
    await queryClient.invalidateQueries({ queryKey: recipeKeys.all });
    sheet.current?.close();
    toast.success(message);
  };
  const apply = useMutation({
    mutationFn: (canvas: Blob) => fitRecipeImage(recipe.id, canvas),
    onSuccess: done(m["recipes.image_fit_saved"]()),
  });
  const restore = useMutation({
    mutationFn: () => restoreRecipeImage(recipe.id),
    onSuccess: done(m["recipes.image_fit_restored"]()),
  });
  const error = preview.error ?? apply.error ?? restore.error;
  return (
    <>
      <Button
        variant="ghost"
        aria-haspopup="dialog"
        onClick={() => {
          apply.reset();
          restore.reset();
          preview.reset();
          if (!recipe.imageFitted) preview.mutate();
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
          {open && recipe.imageFitted && (
            <img
              src={recipeImageUrl(recipe.id, recipe.imageKey, "full")}
              alt={m["recipes.image_fit_preview_alt"]()}
            />
          )}
          {open && !recipe.imageFitted && preview.isPending && (
            <p className="recipe-image-fit-pending" role="status">
              {m["recipes.image_fit_working"]()}
            </p>
          )}
          {previewUrl && !preview.isPending && (
            <>
              <img
                src={previewUrl}
                alt={m["recipes.image_fit_preview_alt"]()}
              />
              <p className="recipe-image-fit-method">
                {preview.data?.painted
                  ? m["recipes.image_fit_method_ai"]()
                  : m["recipes.image_fit_method_mirror"]()}
              </p>
            </>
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
            <>
              <Button
                disabled={!preview.data || preview.isPending || apply.isPending}
                onClick={() =>
                  preview.data && apply.mutate(preview.data.canvas)
                }
              >
                {m["recipes.image_fit_apply"]()}
              </Button>
              {preview.data?.painted && (
                <Button
                  variant="outline"
                  disabled={preview.isPending || apply.isPending}
                  onClick={() => preview.mutate()}
                >
                  <RefreshCw size={20} aria-hidden="true" />
                  {m["recipes.image_fit_retry"]()}
                </Button>
              )}
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}
