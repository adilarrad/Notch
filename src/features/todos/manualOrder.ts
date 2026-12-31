/** Reorder only the visible items, retaining hidden items in their original slots. */
export function reorderItems<T extends {id:string}>(items: T[], source: string, target: string, visible?: readonly string[]): T[] {
  if (source === target) return items;
  const allowed = visible ? new Set(visible) : null;
  const subset = items.filter(item => !allowed || allowed.has(item.id));
  const from = subset.findIndex(item => item.id === source), to = subset.findIndex(item => item.id === target);
  if (from < 0 || to < 0) return items;
  const [moved] = subset.splice(from, 1);
  subset.splice(to, 0, moved);
  let index = 0;
  return items.map(item => !allowed || allowed.has(item.id) ? subset[index++] : item);
}
