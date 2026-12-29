/** In-process integration notifications only. Not a command channel or authorization boundary.
 * No tokens, passwords, OTPs, message bodies, or arbitrary payloads are accepted.
 * Consumers fetch authorized data separately. No persistence or cross-device delivery.
 */
export const EVENT_KINDS = ["account.changed", "calendar.changed", "mail.changed", "reminder.changed", "device.changed", "notion.changed", "clipboard.changed"] as const;
export type IntegrationEventKind = typeof EVENT_KINDS[number];
export interface IntegrationEvent { readonly kind: IntegrationEventKind; readonly at: number }
type Listener = (event: IntegrationEvent) => void;
export function createIntegrationEvents(clock: () => number = Date.now) {
  const listeners = new Map<IntegrationEventKind, Set<Listener>>();
  const known = (kind: IntegrationEventKind) => EVENT_KINDS.includes(kind);
  return {
    subscribe(kind: IntegrationEventKind, listener: Listener): () => void {
      if (!known(kind) || typeof listener !== "function") throw new Error("invalid-event-subscription");
      let group = listeners.get(kind);
      if (!group) { group = new Set(); listeners.set(kind, group); }
      // Separate wrapper per subscription, so each cleanup owns only its own registration.
      const subscription: Listener = event => listener(event);
      group.add(subscription);
      return () => { group.delete(subscription); if (!group.size && listeners.get(kind) === group) listeners.delete(kind); };
    },
    /** Returns failed listener count; never logs subscriber errors or forwards their content. */
    publish(kind: IntegrationEventKind): number {
      if (!known(kind)) throw new Error("invalid-event-kind");
      const event: IntegrationEvent = Object.freeze({ kind, at: clock() });
      const group = listeners.get(kind);
      let failures = 0;
      for (const listener of [...(group ?? [])]) {
        if (!group?.has(listener)) continue;
        try { listener(event); } catch { failures++; }
      }
      return failures;
    },
  };
}
export const integrationEvents = createIntegrationEvents();
