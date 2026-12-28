import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isNative } from "../../platform/native";
import { isNotchWindow } from "../../lib/windowKind";
import { navigate } from "../../notch/nav";
import { note } from "./store";
import { addSticky, removeSticky, stickyIndex, stickyRecord } from "./stickyStore";
import { normalizeSticky, stickyIds, STICKY_COLORS, STICKY_LIMIT } from "./stickyModel";
import { StickyEditor } from "./StickyEditor";
import { Button } from "../../ui/controls";

async function openDesktop(id: string) {
  const n = id === "quick" ? null : normalizeSticky(stickyRecord(id).get());
  if (id !== "quick" && !n) throw new Error("Missing note");
  await invoke("sticky_window_open", { id, pinned: n?.pinned ?? true, geometry: n?.geometry ?? null });
}

function NoteCard({ id, open, remove }: { id: string; open: () => void; remove: () => void }) {
  const raw = stickyRecord(id).use();
  const n = normalizeSticky(raw);
  if (!n) return <div className="rounded-[12px] bg-fill-1 p-3 text-caption text-label-2">Unavailable note <button className="ms-2 underline" onClick={remove}>Remove</button></div>;
  return (
    <article className="flex min-h-28 min-w-0 flex-col rounded-[12px] p-3 text-[#252525]" style={{ backgroundColor: STICKY_COLORS[n.color] }}>
      <div className="truncate text-body font-semibold" title={n.title}>{n.title.trim() || "Untitled"}</div>
      <p className="mt-1 min-h-8 flex-1 line-clamp-3 break-words whitespace-pre-wrap text-caption">{n.text || "Empty note"}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-caption font-medium">
        <button className="rounded-[8px] bg-black/10 px-2 py-1 hover:bg-black/15" onClick={open}>{isNative ? "Open on desktop" : "Edit"}</button>
        <button aria-label={`Delete ${n.title || "note"}`} className="rounded-[8px] px-2 py-1 hover:bg-black/10" onClick={remove}>Delete</button>
      </div>
    </article>
  );
}

export function StickyNotesView() {
  const rawIds = stickyIndex.use();
  const ids = stickyIds(rawIds);
  const quick = note.use();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nativeReady = !isNative || isNotchWindow;
  const open = async (id: string) => {
    setError("");
    if (!isNative) { setEditing(id); return; }
    if (!isNotchWindow) { navigate("sticky-notes"); return; }
    try { await openDesktop(id); } catch (err) { setError(`Could not open note: ${String(err)}`); }
  };
  const create = () => {
    const id = addSticky();
    if (id) void open(id); else setError(`You can save up to ${STICKY_LIMIT} sticky notes.`);
  };
  const confirmDelete = async () => {
    if (!deleting || busy) return;
    setBusy(true); setError("");
    try {
      if (isNative) await invoke("sticky_window_close_note", { id: deleting });
      removeSticky(deleting); setDeleting(null);
    } catch (err) { setError(`Could not delete note: ${String(err)}`); }
    finally { setBusy(false); }
  };
  if (editing) return <div className="flex h-full min-h-0 flex-col gap-2 px-4 pb-2"><div className="flex items-center"><Button onClick={() => setEditing(null)}>Back to notes</Button></div><div className="min-h-0 flex-1 overflow-hidden rounded-[12px]"><StickyEditor id={editing} /></div></div>;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 px-4 pt-1 pb-2">
      <div className="flex items-center justify-between gap-2"><div><div className="text-body font-semibold">Sticky Notes</div><div className="text-caption text-label-3">{ids.length} / {STICKY_LIMIT} saved</div></div><Button primary disabled={!nativeReady || ids.length >= STICKY_LIMIT} onClick={create}>+ New note</Button></div>
      {!nativeReady && <div className="flex items-center justify-between rounded-[12px] bg-fill-1 p-2 text-caption">Manage desktop notes in Notch. <Button onClick={() => navigate("sticky-notes")}>Open Notch</Button></div>}
      <div className="flex items-center gap-2 rounded-[12px] bg-fill-1 px-3 py-2">
        <div className="min-w-0 flex-1"><div className="text-caption font-semibold">Quick note (existing Notes)</div><div className="truncate text-caption text-label-2">{quick || "Empty quick note"}</div></div>
        <Button onClick={() => navigate("notes")}>Edit in Notes</Button>
        {isNative && isNotchWindow && <Button onClick={() => void open("quick")}>Pin preview</Button>}
      </div>
      {error && <div role="alert" className="text-caption text-red">{error}</div>}
      {deleting && <div className="flex items-center justify-between gap-2 rounded-[12px] bg-fill-1 p-2 text-caption"><span>Delete this sticky note permanently?</span><div className="flex gap-1"><Button disabled={busy} onClick={() => setDeleting(null)}>Cancel</Button><Button disabled={busy} primary onClick={() => void confirmDelete()}>Delete</Button></div></div>}
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        {ids.length ? <div className="grid grid-cols-2 gap-2">{ids.map((id) => <NoteCard key={id} id={id} open={() => void open(id)} remove={() => nativeReady ? setDeleting(id) : navigate("sticky-notes")} />)}</div> : <div className="flex h-full items-center justify-center text-caption text-label-3">Create your first desktop sticky note.</div>}
      </div>
    </div>
  );
}
