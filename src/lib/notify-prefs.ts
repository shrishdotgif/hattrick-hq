/** Notification settings: shared by the settings page (client) and server actions. */

export const NOTIFY_EVENTS = [
  { key: "mention", label: "Someone @mentions me" },
  { key: "assigned", label: "I'm assigned a task or asked to review" },
  { key: "client_comment", label: "A client comments on my task" },
  { key: "client_files", label: "A client adds files or links" },
  { key: "client_decision", label: "A client approves or asks for changes" },
] as const;

export const NOTIFY_CHANNELS = [
  { key: "popup", label: "Pop-up" },
  { key: "push", label: "Push" },
  { key: "email", label: "Email" },
] as const;

export type NotifyEvent = (typeof NOTIFY_EVENTS)[number]["key"];
export type NotifyChannel = (typeof NOTIFY_CHANNELS)[number]["key"];
export type NotifyPrefs = Partial<Record<NotifyEvent, Partial<Record<NotifyChannel, boolean>>>>;

/** Which settings row a notification type belongs to ("asked to review" shares the assignment row). */
export function eventOf(type: string): NotifyEvent | null {
  if (type === "review_requested" || type === "review_ready" || type === "review_decision") return "assigned";
  return NOTIFY_EVENTS.some((e) => e.key === type) ? (type as NotifyEvent) : null;
}

/** Everything is on unless the person turned it off. */
export function wants(prefs: NotifyPrefs | null | undefined, type: string, channel: NotifyChannel) {
  const ev = eventOf(type);
  if (!ev) return true;
  return prefs?.[ev]?.[channel] ?? true;
}
