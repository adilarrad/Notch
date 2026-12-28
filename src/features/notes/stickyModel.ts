/** Sticky notes extend Notes; the original quick note stays under its existing key. */
export const STICKY_LIMIT = 50;
export const STICKY_TEXT_LIMIT = 20_000;
export const STICKY_TITLE_LIMIT = 100;
export const STICKY_COLORS = {
  yellow: "#F4E3A3", green: "#C6DFC0", blue: "#CCDDF5", pink: "#F4CBD9", gray: "#E4E5E7",
} as const;
export type StickyColor = keyof typeof STICKY_COLORS;
export type StickyGeometry = { x: number; y: number; width: number; height: number };
export type StickyNote = { title: string; text: string; color: StickyColor; pinned: boolean; geometry: StickyGeometry | null };
export const validStickyId = (id: unknown): id is string => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
export const newSticky = (text = ""): StickyNote => ({ title: "Untitled", text: text.slice(0, STICKY_TEXT_LIMIT), color: "yellow", pinned: true, geometry: null });
export function stickyIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(validStickyId))].slice(0, STICKY_LIMIT) : [];
}
export function stickyGeometry(value: unknown): StickyGeometry | null {
  if (!value || typeof value !== "object") return null;
  const g = value as Partial<StickyGeometry>;
  if (![g.x, g.y, g.width, g.height].every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const { x, y, width, height } = g as StickyGeometry;
  if (Math.abs(x) > 100_000 || Math.abs(y) > 100_000 || width < 200 || width > 1600 || height < 160 || height > 1600) return null;
  return { x: Math.round(x), y: Math.round(y), width, height };
}
export function normalizeSticky(value: unknown): StickyNote | null {
  if (!value || typeof value !== "object") return null;
  const n = value as Partial<StickyNote>;
  if (typeof n.title !== "string" || typeof n.text !== "string") return null;
  return {
    title: n.title.slice(0, STICKY_TITLE_LIMIT), text: n.text.slice(0, STICKY_TEXT_LIMIT),
    color: typeof n.color === "string" && Object.prototype.hasOwnProperty.call(STICKY_COLORS, n.color) ? n.color : "yellow",
    pinned: n.pinned !== false, geometry: stickyGeometry(n.geometry),
  };
}
