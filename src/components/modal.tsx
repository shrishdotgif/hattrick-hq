"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Airtable-style expanded record: opens over the current page, closes with Esc, backdrop or back button. */
export function Modal({ children, fullPageHref }: { children: React.ReactNode; fullPageHref?: string }) {
  const router = useRouter();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target as HTMLElement;
      if (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "SELECT") {
        t.blur();
        return;
      }
      router.back();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [router]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-zinc-900/40 p-2 backdrop-blur-[1px] sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) router.back();
      }}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        className="relative flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-zinc-50 shadow-2xl outline-none"
      >
        <div className="flex items-center justify-end gap-1 border-b border-zinc-200 bg-white px-3 py-2">
          {fullPageHref && (
            <>
              <a href={fullPageHref} className="btn-ghost text-xs" title="Open as a full page">
                ⤢ Open full page
              </a>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(window.location.origin + fullPageHref)}
                className="btn-ghost text-xs"
                title="Copy link"
              >
                🔗 Copy link
              </button>
            </>
          )}
          <button type="button" onClick={() => router.back()} className="btn-ghost text-base" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
}
