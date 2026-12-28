// Public Notch releases, including published prereleases with numeric vX.Y.Z tags.
export const NOTCH_RELEASES = "https://github.com/adilarrad/Notch/releases";
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
function parts(version: string): number[] | null {
  if (!VERSION.test(version)) return null;
  const p = version.split(".").map(Number);
  return p.every(Number.isSafeInteger) ? p : null;
}
function compare(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}
/** Only published releases with the expected portable asset are eligible. */
export function newerNotchRelease(data: unknown, current: string): string | null {
  const installed = parts(current);
  if (!installed || !Array.isArray(data)) throw new Error("Invalid Notch release metadata");
  let best: string | null = null;
  let bestParts = installed;
  for (const release of data) {
    if (!release || typeof release !== "object" || release.draft !== false || typeof release.published_at !== "string") continue;
    if (typeof release.tag_name !== "string" || !release.tag_name.startsWith("v")) continue;
    if (!Array.isArray(release.assets) || !release.assets.some((asset: unknown) =>
      !!asset && typeof asset === "object" && "name" in asset && asset.name === "Notch-Portable-x64.zip")) continue;
    const version = release.tag_name.slice(1);
    const parsed = parts(version);
    if (parsed && compare(parsed, bestParts) > 0) { best = version; bestParts = parsed; }
  }
  return best;
}
