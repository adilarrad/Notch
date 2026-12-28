import { useEffect, useMemo, useRef, useState } from "react";
import { HeaderActions, HeaderButton, SlotScope } from "../../notch/header";
import { TextAa } from "../../ui/iconset";
import { Button } from "../../ui/controls";
import { clipboard, useClipboard } from "../../platform/clipboard";
import { isNative } from "../../platform/native";
import { isNotchWindow } from "../../lib/windowKind";
import { navigate } from "../../notch/nav";
import { settings } from "../../settings/store";
import { presentingNow, usePresenting } from "../privacy/store";
import { saveSnippet } from "../snippets/snippetStore";
import { SNIPPET_TEXT_LIMIT, TEXT_OPERATIONS, transformText, type TextOperation } from "../snippets/snippetModel";
import { ClipboardView } from "./ClipboardView";

/** Keep Crest's history, image preview, paste, and decoder behavior intact. The nested slot
 * lets the original header actions sit next to the new text-tools button without overlapping. */
export function ClipboardEnhancedView() {
  const [tools, setTools] = useState(false);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const hidden = usePresenting();
  if (isNative && !isNotchWindow) return <ClipboardView />;
  return <>
    <HeaderActions>
      {!tools && <div ref={setSlot} className="grid" />}
      <HeaderButton label={tools ? "Back to clipboard history" : "Text tools"} active={tools} disabled={hidden && !tools} onClick={() => setTools((v) => !v)}><TextAa size={14} weight="bold" /></HeaderButton>
    </HeaderActions>
    {tools ? <ClipboardTextTools back={() => setTools(false)} /> : <SlotScope.Provider value={slot}><ClipboardView /></SlotScope.Provider>}
  </>;
}

const labels: Record<TextOperation, string> = { original: "Original", trim: "Trim outer whitespace", uppercase: "Uppercase", lowercase: "Lowercase", "remove-blank-lines": "Remove blank lines", "normalize-newlines": "Normalize line endings (LF)" };
const field = "min-w-0 rounded-[8px] bg-fill-1 px-2 py-1 text-caption text-label outline-none focus-visible:ring-1 focus-visible:ring-label-3";

function ClipboardTextTools({ back }: { back: () => void }) {
  const all = useClipboard();
  const eligible = useMemo(() => all.filter((i) => i.kind === "text" || i.kind === "link"), [all]);
  const hidden = usePresenting();
  const enabled = settings.use((s) => s.tools.some((t) => t.id === "snippets" && t.enabled));
  const [source, setSource] = useState("");
  const [input, setInput] = useState("");
  const [op, setOp] = useState<TextOperation>("original");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [naming, setNaming] = useState(false);
  const [title, setTitle] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  useEffect(() => { if (hidden) { request.current++; setInput(""); setSource(""); setBusy(false); setNaming(false); setTitle(""); setStatus(""); } }, [hidden]);
  const result = transformText(input, op);
  const load = async () => {
    if (!source || presentingNow()) return;
    const token = ++request.current;
    setBusy(true); setStatus(""); setNaming(false);
    try {
      const text = await clipboard.text(Number(source));
      if (token !== request.current || presentingNow()) return;
      if (text === null) { setInput(""); setStatus("Full text unavailable or too large."); }
      else if (text.length > 100_000) { setInput(""); setStatus("Text exceeds the processing limit."); }
      else { setInput(text); setOp("original"); }
    } catch { if (token === request.current) setStatus("Could not read clipboard history."); }
    finally { if (token === request.current) setBusy(false); }
  };
  const copy = async () => {
    if (presentingNow() || !result.trim()) return;
    try { await navigator.clipboard.writeText(result); setStatus("Copied result"); } catch { setStatus("Could not copy result."); }
  };
  const save = () => {
    if (presentingNow() || !enabled) return;
    const id = saveSnippet({ title, category: "", text: result, favorite: false });
    if (id) { setNaming(false); setTitle(""); setStatus("Saved to Snippets"); }
    else setStatus("Could not save. Check the title, text length and snippet limit.");
  };
  if (hidden) return <div className="flex h-full items-center justify-center text-caption text-label-3">Clipboard text hidden in presentation mode.</div>;
  return <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-y-auto px-4 pb-2 pt-1 [scrollbar-width:thin]">
    <div className="flex items-center justify-between gap-1"><span className="text-footnote font-semibold">Text tools</span><div className="flex gap-1">{enabled && <Button onClick={() => navigate("snippets")}>Snippets</Button>}<Button onClick={back}>History</Button></div></div>
    <div className="flex items-center gap-1"><select aria-label="Clipboard entry" className={`${field} flex-1`} value={source} disabled={busy} onChange={(e) => { setSource(e.target.value); setNaming(false); }}><option value="">Choose copied text…</option>{eligible.map((i) => <option key={i.id} value={i.id}>{i.text.replace(/\s+/g, " ").slice(0, 80)}</option>)}</select><Button disabled={!source || busy} onClick={() => void load()}>{busy ? "Loading…" : "Load"}</Button><select aria-label="Text transformation" className={field} value={op} onChange={(e) => { setOp(e.target.value as TextOperation); setNaming(false); }} >{TEXT_OPERATIONS.map((o) => <option key={o} value={o}>{labels[o]}</option>)}</select></div>
    <div className="grid min-h-[54px] flex-1 grid-cols-2 gap-2"><textarea aria-label="Input text" placeholder="Load or paste text" value={input} maxLength={100_000} onChange={(e) => { setInput(e.target.value); setNaming(false); }} className={`${field} min-h-0 resize-none whitespace-pre-wrap`} spellCheck={false} /><textarea aria-label="Transformed result" value={result} readOnly className={`${field} min-h-0 resize-none whitespace-pre-wrap`} /></div>
    <div className="flex flex-wrap items-center gap-1"><Button primary disabled={!result.trim()} onClick={() => void copy()}>Copy result</Button>{enabled && <Button disabled={!result.trim() || result.length > SNIPPET_TEXT_LIMIT} onClick={() => setNaming(true)}>Save as snippet</Button>}<span role="status" className="text-caption text-label-3">{status}</span></div>
    {naming && enabled && <div className="flex flex-col gap-1"><div className="flex items-center gap-1"><input aria-label="Snippet title" placeholder="Snippet title" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} className={`${field} flex-1`} /><Button disabled={!title.trim()} onClick={save}>Save</Button><Button onClick={() => setNaming(false)}>Cancel</Button></div><p className="text-caption text-label-3">Saved locally and included in backups. Do not save passwords or tokens.</p></div>}
  </div>;
}
