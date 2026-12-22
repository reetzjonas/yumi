import { Eye, EyeOff } from "lucide-react";
import { type FormEvent, useState } from "react";
import { FormError } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Pictogram } from "@/components/ui/pictogram";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api-error";
import {
  categoryName,
  type RecipeCategory,
  useCategoryMutation,
  useRecipeCategories,
} from "@/lib/recipe-categories";
import { m } from "@/paraglide/messages";

const text = (event: FormEvent<HTMLFormElement>) =>
  String(new FormData(event.currentTarget).get("name") ?? "").trim();

function CategoryRow({ category }: { category: RecipeCategory }) {
  const [error, setError] = useState<string | null>(null);
  const update = useCategoryMutation(
    (patch: { name?: string | null; hidden?: boolean }) =>
      api["recipe-categories"][":id"].$patch({
        param: { id: category.id },
        json: patch,
      }),
  );
  const run = (patch: { name?: string | null; hidden?: boolean }) =>
    update.mutate(patch, { onError: (cause) => setError(errorMessage(cause)) });
  return (
    <li className="category-row" data-hidden={category.hidden || undefined}>
      <Pictogram icon={category.icon} fallback="🍲" size={28} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          const name = text(event);
          // A default category without a name is shown translated again.
          if (name !== categoryName(category) && (name || category.key))
            run({ name: name || null });
        }}
      >
        <input
          key={categoryName(category)}
          name="name"
          aria-label={m["recipes.category_name"]()}
          defaultValue={categoryName(category)}
          maxLength={60}
          required={category.key === null}
        />
        <Button type="submit" variant="outline" disabled={update.isPending}>
          {m["recipes.category_save"]()}
        </Button>
      </form>
      <Button
        variant="ghost"
        aria-pressed={category.hidden}
        aria-label={
          category.hidden
            ? m["recipes.category_show"]()
            : m["recipes.category_hide"]()
        }
        onClick={() => run({ hidden: !category.hidden })}
      >
        {category.hidden ? (
          <EyeOff aria-hidden="true" size={20} />
        ) : (
          <Eye aria-hidden="true" size={20} />
        )}
      </Button>
      <FormError message={error} />
    </li>
  );
}

export function RecipeCategoryManager() {
  const categories = useRecipeCategories();
  const [error, setError] = useState<string | null>(null);
  const create = useCategoryMutation((name: string) =>
    api["recipe-categories"].$post({ json: { name, icon: null } }),
  );
  return (
    <div className="recipe-library">
      <p className="meta">{m["recipes.categories_intro"]()}</p>
      <ul className="category-list">
        {categories.data?.map((category) => (
          <CategoryRow key={category.id} category={category} />
        ))}
      </ul>
      <form
        className="category-add"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          setError(null);
          create.mutate(text(event), {
            onSuccess: () => form.reset(),
            onError: (cause) => setError(errorMessage(cause)),
          });
        }}
      >
        <input
          name="name"
          aria-label={m["recipes.category_name"]()}
          placeholder={m["recipes.category_new_placeholder"]()}
          maxLength={60}
          required
        />
        <Button type="submit" disabled={create.isPending}>
          {m["recipes.category_add"]()}
        </Button>
      </form>
      <FormError message={error} />
    </div>
  );
}
