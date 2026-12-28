/**
 * A time in the song, in whole seconds: m:ss, or h:mm:ss for a song (`duration`) an hour long or more, so both sides of the
 * progress bar read alike on a long audiobook or video (#192).
 */
export function playbackTime(seconds: number, duration: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const ss = String(s % 60).padStart(2, "0");
  if (duration < 3600) return `${Math.floor(s / 60)}:${ss}`;
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${ss}`;
}

/** Relative seek for finite, seekable tracks; never send out-of-range positions. */
export function seekTarget(position: number, delta: number, duration: number, canSeek: boolean): number | null {
  if (!canSeek || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position) || !Number.isFinite(delta)) return null;
  return Math.max(0, Math.min(duration, position + delta));
}
