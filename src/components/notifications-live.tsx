"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { plainBody } from "@/lib/mentions";
import { wants, type NotifyPrefs } from "@/lib/notify-prefs";
import { registerWorker } from "@/lib/push-client";
import type { Notification } from "@/lib/types";

type Toast = { id: string; title: string; body: string };

const SHOW_MS = 6000;

/** Event the unread badge listens for, so it updates the moment something arrives. */
export const NEW_NOTIFICATION_EVENT = "hq:notification";

function words(n: Notification, who: string, task: string): Omit<Toast, "id"> {
  const body = plainBody(n.message ?? "");
  switch (n.type) {
    case "mention":
      return { title: `${who} mentioned you on ${task}`, body };
    case "assigned":
      return { title: `${who} assigned you ${task}`, body: "" };
    case "review_requested":
      return { title: `${who} asked you to review ${task}`, body: "" };
    case "review_ready":
      return { title: `${task} is ready for your review`, body: `Sent by ${who}` };
    case "review_decision":
      return { title: n.message || `${who} reviewed ${task}`, body: `From ${who}` };
    case "client_comment":
      return { title: `${who} commented on ${task}`, body };
    case "client_files":
      return { title: `${who} added files to ${task}`, body: n.message ?? "" };
    case "client_decision":
      return { title: `${who} responded on ${task}`, body };
    default:
      return { title: `${who} updated ${task}`, body };
  }
}

/**
 * Listens for my new notifications while the app is open: shows a pop-up in the corner
 * (unless I turned pop-ups off for that kind, or muted) and tells the unread badge.
 */
export function NotificationsLive({
  userId,
  prefs,
  mutedUntil,
}: {
  userId: string;
  prefs: NotifyPrefs | null;
  mutedUntil: string | null;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const settings = useRef({ prefs, mutedUntil });
  useEffect(() => {
    settings.current = { prefs, mutedUntil };
  }, [prefs, mutedUntil]);

  useEffect(() => {
    // Keep the push worker installed so alerts keep arriving after updates.
    if (typeof Notification !== "undefined" && Notification.permission === "granted") registerWorker().catch(() => {});
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        async (payload) => {
          const n = payload.new as Notification;
          // The badge re-counts and refreshes what's on screen.
          window.dispatchEvent(new CustomEvent(NEW_NOTIFICATION_EVENT));
          const { prefs: p, mutedUntil: m } = settings.current;
          if (!wants(p, n.type, "popup")) return;
          if (m && Date.parse(m) > Date.now()) return;
          const [{ data: actor }, { data: task }] = await Promise.all([
            n.actor_id
              ? supabase.from("profiles").select("full_name,email").eq("id", n.actor_id).maybeSingle()
              : Promise.resolve({ data: null }),
            n.task_id
              ? supabase.from("tasks").select("title").eq("id", n.task_id).maybeSingle()
              : n.ops_task_id
                ? supabase.from("ops_tasks").select("title").eq("id", n.ops_task_id).maybeSingle()
                : n.client_id
                  ? supabase.from("clients").select("title:name").eq("id", n.client_id).maybeSingle()
                  : Promise.resolve({ data: null }),
          ]);
          const who = actor?.full_name || actor?.email?.split("@")[0] || "Someone";
          const toast = { id: n.id, ...words(n, who, task?.title ?? "a task") };
          setToasts((t) => [...t.filter((x) => x.id !== n.id), toast].slice(-3));
          setTimeout(() => setToasts((t) => t.filter((x) => x.id !== n.id)), SHOW_MS);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto rounded-xl border border-zinc-200/80 bg-white p-3.5 text-sm shadow-pop">
          <div className="font-semibold text-zinc-900">{t.title}</div>
          {t.body && <p className="mt-0.5 line-clamp-2 text-zinc-600">{t.body}</p>}
          <div className="mt-2 flex gap-3 text-xs">
            <a href={`/n/${t.id}`} className="font-medium text-brand-600 hover:text-brand-700">
              Open
            </a>
            <button type="button" className="font-medium text-zinc-500 hover:text-zinc-800" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
              Dismiss
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
