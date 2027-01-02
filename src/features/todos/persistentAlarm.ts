/** Reminder-only phrase loop. The caller supplies outstanding, audible alarms
 * (not merely newly delivered IDs). Never interrupts the shared timer audio.
 * The scheduler must call update after acknowledge, snooze, done or mute. */
export interface AlarmPhraseDriver {
  busy(): boolean;
  play(choices: readonly unknown[]): void | (()=>void);
  schedule(callback: () => void, delayMs: number): () => void;
}
export function createPersistentAlarm(driver: AlarmPhraseDriver, pauseMs = 3000) {
  let choices: readonly unknown[] = [];
  let cancel: (() => void) | undefined;
  let waitingForEnd = false;
  let stopPhrase: (()=>void) | undefined;
  function stopOwnedPhrase() { stopPhrase?.(); stopPhrase=undefined; }
  function clear() { cancel?.(); cancel = undefined; }
  function later(ms: number) { clear(); cancel = driver.schedule(() => { cancel = undefined; tick(); }, ms); }
  function tick() {
    if (!choices.length) return;
    if (driver.busy()) { later(250); return; }
    if (waitingForEnd) { waitingForEnd = false; stopPhrase=undefined; later(pauseMs); return; }
    try { stopPhrase=driver.play(choices) || undefined; } catch { /* Retain visual notification and retry. */ }
    waitingForEnd = true;
    later(250);
  }
  return {
    update(next: readonly unknown[]) {
      choices = [...next];
      if (!choices.length) { clear(); stopOwnedPhrase(); waitingForEnd = false; }
      else if (!cancel) tick();
    },
    dispose() { choices = []; clear(); stopOwnedPhrase(); waitingForEnd = false; },
  };
}
