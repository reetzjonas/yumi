import { X } from "lucide-react";
import { useId, useState } from "react";
import { useRecipeTags } from "@/lib/recipes";
import { m } from "@/paraglide/messages";

const same = (a: string, b: string) =>
  a.toLocaleLowerCase("de") === b.toLocaleLowerCase("de");

/**
 * Tags as removable chips with suggestions from the household's tags. A typed
 * tag that differs only in case takes the existing spelling. The value goes
 * into a hidden `tags` field as a comma list, which the editor already reads.
 */
export function RecipeTagInput({
  defaultTags,
}: {
  readonly defaultTags: readonly string[];
}) {
  const id = useId();
  const known = useRecipeTags();
  const [tags, setTags] = useState<readonly string[]>(defaultTags);
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const typed = raw.replaceAll(",", "").trim();
    setDraft("");
    if (!typed || tags.some((tag) => same(tag, typed))) return;
    const existing = known.data?.find((row) => same(row.tag, typed))?.tag;
    setTags([...tags, (existing ?? typed).slice(0, 40)]);
  };
  const suggestions =
    known.data?.filter((row) => !tags.some((tag) => same(tag, row.tag))) ?? [];
  return (
    <div className="field">
      <label htmlFor={`${id}-input`}>{m["recipes.tags"]()}</label>
      <input type="hidden" name="tags" value={tags.join(",")} />
      {tags.length > 0 && (
        <ul className="chip-row recipe-tag-chips">
          {tags.map((tag) => (
            <li key={tag}>
              <button
                type="button"
                className="chip"
                aria-label={m["recipes.tag_remove"]({ tag })}
                onClick={() => setTags(tags.filter((other) => other !== tag))}
              >
                {tag}
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={`${id}-input`}
        list={`${id}-suggestions`}
        value={draft}
        placeholder={m["recipes.tag_add"]()}
        aria-describedby={`${id}-hint`}
        maxLength={40}
        disabled={tags.length >= 20}
        onChange={(event) => {
          const value = event.target.value;
          if (value.includes(",")) add(value);
          else setDraft(value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add(draft);
          } else if (event.key === "Backspace" && !draft && tags.length > 0)
            setTags(tags.slice(0, -1));
        }}
        onBlur={() => add(draft)}
      />
      <datalist id={`${id}-suggestions`}>
        {suggestions.map((row) => (
          <option key={row.tag} value={row.tag} />
        ))}
      </datalist>
      <p id={`${id}-hint`} className="meta">
        {m["recipes.tags_hint"]()}
      </p>
    </div>
  );
}
