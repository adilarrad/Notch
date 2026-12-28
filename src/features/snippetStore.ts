import { createStore } from "../../lib/store";
import { snippetsFrom, validDraft, SNIPPET_LIMIT, type Snippet, type SnippetDraft } from "./snippetModel";

// Uses the existing notch: persistence/backup mechanism. Mutated only in the main Notch window.
export const snippets = createStore<Snippet[]>([], { persist: "text-snippets" });
export function saveSnippet(draft: SnippetDraft, id?: string): string | null {
  if (!validDraft(draft)) return null;
  const all = snippetsFrom(snippets.get());
  if (id ? !all.some((s) => s.id === id) : all.length >= SNIPPET_LIMIT) return null;
  const key = id ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const saved: Snippet = { id: key, title: draft.title.trim(), category: draft.category.trim(), text: draft.text, favorite: draft.favorite, updatedAt: Date.now() };
  snippets.set([saved, ...all.filter((s) => s.id !== key)]);
  return key;
}
export function deleteSnippet(id: string) {
  snippets.set((all) => snippetsFrom(all).filter((s) => s.id !== id));
}
