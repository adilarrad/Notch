import { useState } from "react";
import { STICKY_COLORS, STICKY_TEXT_LIMIT, STICKY_TITLE_LIMIT, normalizeSticky, type StickyColor } from "./stickyModel";
import { editSticky, stickyRecord } from "./stickyStore";

/** Used in the desktop window, and in the browser demo when no native window exists. */
export function StickyEditor({ id, onPin }: { id: string; onPin?: (pinned: boolean) => Promise<void> }) {
  const raw = stickyRecord(id).use();
  const n = normalizeSticky(raw);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!n) return <div className="p-4 text-label">Note unavailable.</div>;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3 text-[#252525]" style={{ backgroundColor: STICKY_COLORS[n.color] }}>
      <input aria-label="Note title" dir="auto" maxLength={STICKY_TITLE_LIMIT} value={n.title} onChange={(e) => editSticky(id, { title: e.target.value })} className="w-full rounded-[8px] bg-black/5 px-2 py-1 text-body font-semibold outline-none focus-visible:ring-1 focus-visible:ring-black/40" />
      <textarea aria-label="Note text" dir="auto" maxLength={STICKY_TEXT_LIMIT} value={n.text} onChange={(e) => editSticky(id, { text: e.target.value })} placeholder="Write a note..." className="min-h-0 flex-1 resize-none rounded-[8px] bg-black/5 p-2 text-body outline-none placeholder:text-black/45 focus-visible:ring-1 focus-visible:ring-black/40" />
      <div className="flex flex-wrap items-center justify-between gap-2 text-caption">
        <div className="flex items-center gap-1.5" role="group" aria-label="Note color">
          {(Object.keys(STICKY_COLORS) as StickyColor[]).map((color) => <button key={color} type="button" title={color} aria-label={`${color} note`} aria-pressed={n.color === color} onClick={() => editSticky(id, { color })} className="size-5 rounded-full border border-black/20 focus-visible:outline-2" style={{ background: STICKY_COLORS[color], boxShadow: n.color === color ? "0 0 0 2px #333" : undefined }} />)}
        </div>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={n.pinned} disabled={busy} onChange={(e) => {
            const pinned = e.target.checked;
            setBusy(true); setError("");
            void (async () => { try { await onPin?.(pinned); editSticky(id, { pinned }); } catch { setError("Could not change pin state."); } finally { setBusy(false); } })();
          }} /> Always on top
        </label>
      </div>
      {error && <div role="alert" className="text-caption text-[#8a1515]">{error}</div>}
    </div>
  );
}
