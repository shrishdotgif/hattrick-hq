"use client";

import { useState, useTransition } from "react";
import { saveNotifyPrefs, setMute } from "@/app/actions/notify";
import { NOTIFY_CHANNELS, NOTIFY_EVENTS, wants, type NotifyChannel, type NotifyEvent, type NotifyPrefs } from "@/lib/notify-prefs";
import { PushControls } from "./push-controls";

function tomorrowAt9() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d;
}

export function NotificationSettings({
  prefs: initial,
  mutedUntil,
  client = false,
}: {
  prefs: NotifyPrefs;
  /** Only when still in the future. */
  mutedUntil: string | null;
  /** Client accounts are only ever notified about @mentions. */
  client?: boolean;
}) {
  const events = client ? NOTIFY_EVENTS.filter((e) => e.key === "mention") : NOTIFY_EVENTS;
  const [prefs, setPrefs] = useState<NotifyPrefs>(initial);
  const [muted, setMuted] = useState<string | null>(mutedUntil);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function toggle(e: NotifyEvent, c: NotifyChannel) {
    const next: NotifyPrefs = { ...prefs, [e]: { ...prefs[e], [c]: !wants(prefs, e, c) } };
    setPrefs(next);
    start(async () => {
      const r = await saveNotifyPrefs(next);
      setMsg(r.error ?? "Saved");
    });
  }

  function mute(until: Date | null) {
    start(async () => {
      const iso = until ? until.toISOString() : null;
      const r = await setMute(iso);
      if (r.error) setMsg(r.error);
      else setMuted(iso);
    });
  }

  return (
    <div className="space-y-6">
      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="p-3 font-medium">Tell me when…</th>
              {NOTIFY_CHANNELS.map((c) => (
                <th key={c.key} className="w-20 p-3 text-center font-medium">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {events.map((e) => (
              <tr key={e.key}>
                <td className="p-3">{e.label}</td>
                {NOTIFY_CHANNELS.map((c) => (
                  <td key={c.key} className="p-3 text-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-zinc-900"
                      aria-label={`${c.label}: ${e.label}`}
                      checked={wants(prefs, e.key, c.key)}
                      onChange={() => toggle(e.key, c.key)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-zinc-100 px-3 py-2 text-xs text-zinc-500">
          Everything still lands in your Notifications inbox. Pop-ups show in the corner while Hattrick HQ is open; push
          shows on your computer or phone when it isn&apos;t.
          {msg && <span className="ml-2 text-zinc-700">{pending ? "Saving…" : msg}</span>}
        </p>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-medium">Mute</h2>
        {muted ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>
              Pop-ups and push are muted until{" "}
              <strong>{new Date(muted).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}</strong>.
            </span>
            <button type="button" className="btn-secondary" disabled={pending} onClick={() => mute(null)}>
              Unmute
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" disabled={pending} onClick={() => mute(new Date(Date.now() + 60 * 60 * 1000))}>
              For 1 hour
            </button>
            <button type="button" className="btn-secondary" disabled={pending} onClick={() => mute(tomorrowAt9())}>
              Until tomorrow 9 AM
            </button>
          </div>
        )}
        <p className="text-xs text-zinc-500">Muting quiets pop-ups and push. Emails follow the switches above.</p>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-medium">Push alerts on this device</h2>
        <PushControls />
      </section>
    </div>
  );
}
