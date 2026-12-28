import { useMemo, useState } from "react";
import { Button } from "../../ui/controls";
import { isNative } from "../../platform/native";
import { isNotchWindow } from "../../lib/windowKind";
import { navigate } from "../../notch/nav";
import { settings } from "../../settings/store";
import { presentingNow, usePresenting } from "../privacy/store";
import { deleteSnippet, saveSnippet, snippets } from "./snippetStore";
import { renderSnippet, searchSnippets, snippetsFrom, validDraft, variableNames, SNIPPET_CATEGORY_LIMIT, SNIPPET_LIMIT, SNIPPET_TEXT_LIMIT, SNIPPET_TITLE_LIMIT, VARIABLE_VALUE_LIMIT, type SnippetDraft } from "./snippetModel";

const blank = (): SnippetDraft => ({ title: "", category: "", text: "", favorite: false });
const field = "min-w-0 rounded-[8px] bg-fill-1 px-2 py-1.5 text-footnote text-label outline-none focus-visible:ring-1 focus-visible:ring-label-3 placeholder:text-label-4";

export function SnippetView() {
  const raw = snippets.use();
  const items = useMemo(() => snippetsFrom(raw), [raw]);
  const hidden = usePresenting();
  const clipboardEnabled = settings.use((s) => s.tools.some((t) => t.id === "clipboard" && t.enabled));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [favorites, setFavorites] = useState(false);
  const [id, setId] = useState<string | undefined>(undefined);
  const [draft, setDraft] = useState<SnippetDraft>(blank);
  const [values, setValues] = useState<Record<string, string>>({});
  const [status, setStatus] = useState("");
  const [deleting, setDeleting] = useState(false);
  const selected = items.find((s) => s.id === id);
  const dirty = selected ? ["title", "category", "text", "favorite"].some((key) => draft[key as keyof SnippetDraft] !== selected[key as keyof SnippetDraft]) : !!(draft.title || draft.category || draft.text || draft.favorite);
  const names = useMemo(() => variableNames(draft.text), [draft.text]);
  const cats = useMemo(() => [...new Set(items.map((s) => s.category))].sort(), [items]);
  const found = useMemo(() => searchSnippets(items, query, category, favorites), [items, query, category, favorites]);
  const output = renderSnippet(draft.text, values);
  const writable = !isNative || isNotchWindow;
  const choose = (next?: string) => {
    if (dirty) { setStatus("Save or discard your changes before switching."); return; }
    load(next);
  };
  const load = (next?: string) => {
    const s = items.find((item) => item.id === next);
    setId(s?.id); setDraft(s ? { title: s.title, category: s.category, text: s.text, favorite: s.favorite } : blank());
    setValues({}); setStatus(""); setDeleting(false);
  };
  const edit = (change: Partial<SnippetDraft>) => { setDraft((old) => ({ ...old, ...change })); setStatus(""); setDeleting(false); };
  const save = () => {
    if (!writable || presentingNow()) return;
    const next = saveSnippet(draft, id);
    if (next) { setId(next); setDraft((d) => ({ ...d, title: d.title.trim(), category: d.category.trim() })); setStatus("Saved"); }
    else setStatus("Could not save. Check the title, text and storage limit.");
  };
  const copy = async () => {
    if (presentingNow() || output === null || !output.trim()) return;
    try { await navigator.clipboard.writeText(output); setStatus("Copied"); }
    catch { setStatus("Could not copy text."); }
  };
  if (!writable) return <div className="flex h-full flex-col items-center justify-center gap-2"><span className="text-caption text-label-2">Manage snippets in Notch.</span><Button onClick={() => navigate("snippets")}>Open Notch</Button></div>;
  if (hidden) return <div className="flex h-full items-center justify-center text-caption text-label-3">Snippets hidden in presentation mode.</div>;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 px-4 pt-1 pb-2">
      <div className="flex items-center justify-between gap-2"><span className="text-body font-semibold">Snippets <span className="text-caption font-normal text-label-3">{items.length}/{SNIPPET_LIMIT}</span></span><div className="flex gap-1">{clipboardEnabled && <Button onClick={() => navigate("clipboard")}>Clipboard</Button>}<Button primary disabled={items.length >= SNIPPET_LIMIT} onClick={() => choose()}>+ New</Button></div></div>
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex w-[37%] min-w-0 shrink-0 flex-col gap-1.5">
          <input aria-label="Search snippets" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} className={field} />
          <div className="flex items-center gap-1"><select aria-label="Filter by category" value={category === null ? "*" : `cat:${category}`} onChange={(e) => setCategory(e.target.value === "*" ? null : e.target.value.slice(4))} className={`${field} flex-1`}><option value="*">All categories</option>{cats.map((c) => <option key={c} value={`cat:${c}`}>{c || "Uncategorized"}</option>)}</select><button className="rounded-[8px] bg-fill-1 px-2 py-1 text-footnote" aria-label="Favorites only" aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>{favorites ? "★" : "☆"}</button></div>
          <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">{found.map((s) => <button key={s.id} onClick={() => choose(s.id)} className={`mb-1 flex w-full min-w-0 flex-col rounded-[10px] p-2 text-start ${s.id === id ? "bg-fill-3" : "bg-fill-1 hover:bg-fill-2"}`}><span className="w-full truncate text-footnote font-medium">{s.favorite ? "★ " : ""}{s.title}</span><span className="w-full truncate text-caption text-label-3">{s.category || "Uncategorized"} · {s.text.replace(/\s+/g, " ").slice(0, 80)}</span></button>)}{!found.length && <p className="p-2 text-caption text-label-3">No matching snippets.</p>}</div>
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 overflow-y-auto [scrollbar-width:thin]">
          <div className="flex gap-1"><input aria-label="Title" placeholder="Title" value={draft.title} maxLength={SNIPPET_TITLE_LIMIT} onChange={(e) => edit({ title: e.target.value })} className={`${field} flex-1`} /><button aria-label="Favorite" aria-pressed={draft.favorite} onClick={() => edit({ favorite: !draft.favorite })} className="rounded-[8px] bg-fill-1 px-2">{draft.favorite ? "★" : "☆"}</button></div>
          <input aria-label="Category" placeholder="Category (optional)" value={draft.category} maxLength={SNIPPET_CATEGORY_LIMIT} onChange={(e) => edit({ category: e.target.value })} className={field} />
          <textarea aria-label="Snippet text" placeholder="Reusable text or code…" value={draft.text} maxLength={SNIPPET_TEXT_LIMIT} spellCheck={false} onChange={(e) => { edit({ text: e.target.value }); setValues({}); }} className={`${field} min-h-[76px] flex-1 resize-none whitespace-pre-wrap`} />
          {names.length > 0 && <div className="flex flex-col gap-1 rounded-[10px] bg-fill-1 p-2"><span className="text-caption text-label-3">Fill template variables before copying.</span>{names.slice(0, 24).map((name) => <label key={name} className="flex items-center gap-1 text-caption"><span className="max-w-[40%] truncate">{name}</span><input className={`${field} flex-1 bg-fill-2`} value={Object.hasOwn(values, name) ? values[name] : ""} maxLength={VARIABLE_VALUE_LIMIT} onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))} placeholder="Value" /></label>)}<Button onClick={() => setValues(Object.fromEntries(names.map((name) => [name, ""]))) }>Use empty values</Button></div>}
          <div className="flex flex-wrap gap-1"><Button primary disabled={!validDraft(draft) || (!id && items.length >= SNIPPET_LIMIT)} onClick={save}>Save</Button><Button disabled={output === null || !output.trim()} onClick={() => void copy()}>Copy</Button>{dirty && <Button onClick={() => load(id)}>Discard edits</Button>}{id && <Button onClick={() => setDeleting(true)}>Delete</Button>}</div>
          {deleting && <div className="flex flex-wrap items-center gap-1 text-caption text-label-2">Delete saved snippet?<Button onClick={() => setDeleting(false)}>Cancel</Button><Button primary onClick={() => { if (!presentingNow() && id) { deleteSnippet(id); load(); } }}>Delete</Button></div>}
          <p className="text-caption text-label-3">Use {"{{name}}"} for a variable. Saved snippets are local and included in backups; do not store secrets.</p>
        </div>
      </div>
      <div role="status" className="min-h-4 text-caption text-label-2">{status}</div>
    </div>
  );
}
