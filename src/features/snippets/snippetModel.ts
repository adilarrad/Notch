/** Saved, user-selected reusable text. This is not a second clipboard history. */
export const SNIPPET_LIMIT = 100;
export const SNIPPET_TEXT_LIMIT = 8000;
export const SNIPPET_TITLE_LIMIT = 100;
export const SNIPPET_CATEGORY_LIMIT = 60;
export const VARIABLE_LIMIT = 24;
export const VARIABLE_VALUE_LIMIT = 1000;
const ID = /^[a-f0-9]{32}$/;
export type Snippet = { id: string; title: string; category: string; text: string; favorite: boolean; updatedAt: number };
export type SnippetDraft = Pick<Snippet, "title" | "category" | "text" | "favorite">;

export function validDraft(d: SnippetDraft): boolean {
  return d.title.trim().length > 0 && d.title.length <= SNIPPET_TITLE_LIMIT &&
    d.category.length <= SNIPPET_CATEGORY_LIMIT && d.text.trim().length > 0 &&
    d.text.length <= SNIPPET_TEXT_LIMIT && variableNames(d.text).length <= VARIABLE_LIMIT;
}

export function snippetsFrom(raw: unknown): Snippet[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: Snippet[] = [];
  for (const v of raw) {
    if (!v || typeof v !== "object") continue;
    const s = v as Partial<Snippet>;
    if (typeof s.id !== "string" || !ID.test(s.id) || seen.has(s.id) ||
        typeof s.title !== "string" || typeof s.text !== "string" || typeof s.category !== "string" ||
        typeof s.favorite !== "boolean" || typeof s.updatedAt !== "number" || !Number.isFinite(s.updatedAt)) continue;
    const row: Snippet = { id: s.id, title: s.title, category: s.category, text: s.text, favorite: s.favorite, updatedAt: s.updatedAt };
    if (!validDraft(row)) continue;
    seen.add(row.id);
    result.push(row);
    if (result.length >= SNIPPET_LIMIT) break;
  }
  return result;
}

export function searchSnippets(items: Snippet[], query: string, category: string | null, favorites: boolean): Snippet[] {
  const q = query.trim().toLocaleLowerCase();
  return items.filter((s) => (!favorites || s.favorite) && (category === null || s.category === category) &&
    (!q || [s.title, s.category, s.text].some((part) => part.toLocaleLowerCase().includes(q))))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt - a.updatedAt);
}

/** Only an explicitly marked {{variable}} is substituted. No evaluation, recursive expansion or stored values. */
const marker = () => /\{\{([A-Za-z][A-Za-z0-9_-]{0,39})\}\}/g;
export function variableNames(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(marker()), (m) => m[1]))];
}
export function renderSnippet(text: string, values: Record<string, string>): string | null {
  if (text.length > SNIPPET_TEXT_LIMIT) return null;
  const names = variableNames(text);
  if (names.length > VARIABLE_LIMIT || names.some((n) => !Object.hasOwn(values, n) || typeof values[n] !== "string" || values[n].length > VARIABLE_VALUE_LIMIT)) return null;
  const rendered = text.replace(marker(), (_all, key: string) => values[key]);
  return rendered.length <= 100_000 ? rendered : null;
}

/** Additional text operations only; Crest already implements structured decoding/formatting. */
export const TEXT_OPERATIONS = ["original", "trim", "uppercase", "lowercase", "remove-blank-lines", "normalize-newlines"] as const;
export type TextOperation = typeof TEXT_OPERATIONS[number];
export function transformText(text: string, op: TextOperation): string {
  switch (op) {
    case "trim": return text.trim();
    case "uppercase": return text.toLocaleUpperCase();
    case "lowercase": return text.toLocaleLowerCase();
    case "remove-blank-lines": return text.replace(/\r\n?/g, "\n").split("\n").filter((line) => line.trim() !== "").join("\n");
    case "normalize-newlines": return text.replace(/\r\n?/g, "\n");
    default: return text;
  }
}
