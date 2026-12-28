import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { note } from "./store";
import { StickyEditor } from "./StickyEditor";
import { editSticky, stickyRecord } from "./stickyStore";
import { stickyGeometry, validStickyId, type StickyGeometry } from "./stickyModel";

const current = getCurrentWindow();
const id = current.label.startsWith("sticky-") ? current.label.slice(7) : "";

function QuickPreview() {
  const text = note.use();
  const [pinned, setPinned] = useState(true);
  const [error, setError] = useState("");
  return <div className="flex h-full min-h-0 flex-col gap-2 bg-[#F4E3A3] p-3 text-[#252525]"><div className="text-body font-semibold">Quick note</div><div className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words rounded-[8px] bg-black/5 p-2 text-body select-text">{text || "Empty quick note"}</div><label className="flex items-center gap-2 text-caption"><input type="checkbox" checked={pinned} onChange={(e) => { const on = e.target.checked; void invoke("sticky_window_pin", { pinned: on }).then(() => { setPinned(on); setError(""); }, () => setError("Could not change pin state.")); }} />Always on top</label><div className="text-caption">Live preview. Edit in the original Notes tool.</div>{error && <div role="alert" className="text-caption">{error}</div>}</div>;
}

function DesktopNote({ noteId }: { noteId: string }) {
  const record = stickyRecord(noteId).use();
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let ticket = 0;
    const save = async () => {
      const mine = ++ticket;
      try {
        const g = stickyGeometry(await invoke<StickyGeometry>("sticky_window_geometry"));
        if (active && mine === ticket && g) editSticky(noteId, { geometry: g });
      } catch { /* The native window may already be gone. */ }
    };
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(() => void save(), 180); };
    const off = [current.onMoved(schedule), current.onResized(schedule), current.onFocusChanged(({ payload }) => { if (!payload) void save(); })];
    void save();
    return () => { active = false; window.clearTimeout(timer); for (const p of off) void p.then((f) => f()).catch(() => {}); };
  }, [noteId]);
  useEffect(() => { if (!record) void invoke("sticky_window_close").catch(() => {}); }, [record]);
  return <StickyEditor id={noteId} onPin={(pinned) => invoke<void>("sticky_window_pin", { pinned })} />;
}

export function StickyNoteWindow() {
  if (id === "quick") return <QuickPreview />;
  if (!validStickyId(id)) return <div className="p-3 text-label">Invalid note.</div>;
  return <DesktopNote noteId={id} />;
}
