"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Link2, Maximize2, X } from "lucide-react";

/** Airtable-style expanded record: opens over the current page, closes with Esc, backdrop or back button. */
export function Modal({ children, fullPageHref }: { children: React.ReactNode; fullPageHref: string }) {
  const router = useRouter();
  const panel = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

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
      className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/40 backdrop-blur-[2px] sm:items-start sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) router.back();
      }}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        className="relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-t-2xl bg-canvas shadow-2xl ring-1 ring-black/10 outline-none sm:max-h-full sm:rounded-2xl"
      >
        <div className="flex items-center gap-1 border-b border-zinc-200/80 bg-white px-3 py-2">
          <span className="mx-auto h-1 w-10 rounded-full bg-zinc-200 sm:hidden" aria-hidden />
          <div className="absolute right-3 flex items-center gap-0.5 sm:static sm:ml-auto">
            <a href={fullPageHref} className="btn-ghost hidden text-xs sm:inline-flex" title="Open as a full page">
              <Maximize2 className="h-3.5 w-3.5" /> Open full page
            </a>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(window.location.origin + fullPageHref);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="btn-ghost text-xs"
              title="Copy link"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Link2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{copied ? "Copied" : "Copy link"}</span>
            </button>
            <span className="mx-1 hidden h-5 w-px bg-zinc-200 sm:block" />
            <button type="button" onClick={() => router.back()} className="icon-btn" aria-label="Close" title="Close (Esc)">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
}
