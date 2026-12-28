/** Statistics for the stored note, matching the checklist syntax used by listHtml. */
export function noteStats(text: string): { characters: number; checkboxes: number; completed: number } {
  let checkboxes = 0;
  let completed = 0;
  for (const match of text.matchAll(/^ *- \[( |x)\] /gm)) {
    checkboxes++;
    if (match[1] === "x") completed++;
  }
  return { characters: Array.from(text).length, checkboxes, completed };
}
