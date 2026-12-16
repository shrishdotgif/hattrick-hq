"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { NEW_NOTIFICATION_EVENT } from "./notifications-live";

const EVERY_MS = 30_000;

/**
 * The unread notification count, kept fresh while the app is open.
 * The layout around it is rendered once and not again on client navigation,
 * so without this the count only changed after a full page reload.
 */
export function UnreadBadge({
  initial,
  variant = "pill",
  className = "count ml-auto bg-brand-600 text-white",
}: {
  initial: number;
  variant?: "pill" | "text";
  className?: string;
}) {
  const [unread, setUnread] = useState(initial);
  const [seenInitial, setSeenInitial] = useState(initial);
  const last = useRef(initial);
  const router = useRouter();

  // A fresh server render (after marking read, or a refresh) wins over the last poll.
  if (initial !== seenInitial) {
    setSeenInitial(initial);
    setUnread(initial);
  }
  useEffect(() => {
    last.current = initial;
  }, [initial]);

  useEffect(() => {
    let stopped = false;
    async function check() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/notifications/unread", { cache: "no-store" });
        if (!res.ok || stopped) return;
        const { unread: n } = (await res.json()) as { unread: number };
        if (n > last.current) router.refresh(); // new notifications: refresh lists on screen too
        last.current = n;
        setUnread(n);
      } catch {
        // offline or signed out: try again next time
      }
    }
    const timer = setInterval(check, EVERY_MS);
    window.addEventListener("focus", check);
    window.addEventListener(NEW_NOTIFICATION_EVENT, check);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener(NEW_NOTIFICATION_EVENT, check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);

  if (!unread) return null;
  if (variant === "text") return <> ({unread})</>;
  return <span className={className}>{unread}</span>;
}
