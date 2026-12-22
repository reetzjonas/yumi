import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { FormError } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ensureOk, errorMessage } from "@/lib/api-error";
import { useRecipeTags } from "@/lib/recipes";
import { m } from "@/paraglide/messages";

function TagRow({ tag, count }: { tag: string; count: number }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const onSettled = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["recipes"] }),
    onError: (cause: Error) => setError(errorMessage(cause)),
  };
  const rename = useMutation({
    mutationFn: async (to: string) =>
      ensureOk(await api.recipes.tags.$patch({ json: { from: tag, to } })),
    ...onSettled,
  });
  const remove = useMutation({
    mutationFn: async () =>
      ensureOk(await api.recipes.tags.$delete({ json: { tag } })),
    ...onSettled,
  });
  return (
    <li className="category-row">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          const to = String(
            new FormData(event.currentTarget).get("name") ?? "",
          ).trim();
          if (to && to !== tag) rename.mutate(to);
        }}
      >
        <input
          key={tag}
          name="name"
          aria-label={m["recipes.tag_name"]({ tag })}
          defaultValue={tag}
          maxLength={40}
          required
        />
        <Button type="submit" variant="outline" disabled={rename.isPending}>
          {m["recipes.tag_save"]()}
        </Button>
      </form>
      <span className="meta">
        {count === 1
          ? m["recipes.tags_count_one"]()
          : m["recipes.tags_count"]({ count })}
      </span>
      <Button
        variant="ghost"
        aria-label={m["recipes.tag_delete"]({ tag })}
        disabled={remove.isPending}
        onClick={() => {
          setError(null);
          if (window.confirm(m["recipes.tag_delete_confirm"]({ tag, count })))
            remove.mutate();
        }}
      >
        <Trash2 aria-hidden="true" size={20} />
      </Button>
      <FormError message={error} />
    </li>
  );
}

/** Rename, merge (rename onto an existing tag) and delete household tags. */
export function RecipeTagManager() {
  const tags = useRecipeTags();
  return (
    <div className="recipe-library">
      <p className="meta">{m["recipes.tags_intro"]()}</p>
      {tags.data?.length === 0 ? (
        <p className="meta">{m["recipes.tags_none"]()}</p>
      ) : (
        <ul className="category-list">
          {tags.data?.map((row) => (
            <TagRow key={row.tag} tag={row.tag} count={row.count} />
          ))}
        </ul>
      )}
    </div>
  );
}
