"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "@/lib/pdf";

/** Open the PDF at `src` (once per version). */
export function usePdf(src: string) {
  const [state, setState] = useState<{ src: string; doc: PDFDocumentProxy | null; error: string | null }>({ src, doc: null, error: null });
  useEffect(() => {
    let alive = true;
    let close: (() => Promise<void>) | null = null;
    if (!src) return;
    import("@/lib/pdf")
      .then(({ openPdf }) => openPdf(src))
      .then((opened) => {
        close = opened.close;
        if (alive) setState({ src, doc: opened.doc, error: null });
        else void opened.close();
      })
      .catch((e: Error) => alive && setState({ src, doc: null, error: e?.message || "Couldn't open this PDF" }));
    return () => {
      alive = false;
      if (close) void close();
    };
  }, [src]);
  // Ignore what belongs to the previous file while the next one opens.
  return state.src === src ? state : { src, doc: null, error: null };
}

/**
 * One page, drawn to fit `box` (the space available, in CSS pixels) times `zoom`.
 * Each draw goes into a fresh canvas that replaces the old one when it's done, so flipping pages
 * never shows a blank frame and never draws twice into the same canvas.
 */
export function PdfPage({
  doc,
  page,
  box,
  zoom = 1,
}: {
  doc: PDFDocumentProxy;
  page: number;
  box: { w: number; h: number };
  zoom?: number;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState<{ page: number; r: number } | null>(null);

  useEffect(() => {
    let alive = true;
    doc.getPage(page).then((p) => {
      const v = p.getViewport({ scale: 1 });
      if (alive) setRatio({ page, r: v.width / v.height });
    });
    return () => {
      alive = false;
    };
  }, [doc, page]);

  const r = ratio?.page === page ? ratio.r : (ratio?.r ?? 0.75);
  const fitW = Math.max(80, Math.min(box.w, box.h * r));
  const cssW = Math.round(fitW * zoom);
  const cssH = Math.round(cssW / r);

  useEffect(() => {
    if (!ratio || ratio.page !== page) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    const timer = setTimeout(async () => {
      const p = await doc.getPage(page);
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      // Very large zooms on phones can exceed the browser's canvas limit; cap the pixel count.
      const scale = Math.min((cssW / base.width) * dpr, Math.sqrt(16_000_000 / (base.width * base.height)));
      const viewport = p.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = "block h-full w-full";
      task = p.render({ canvas, viewport });
      try {
        await task.promise;
        if (!cancelled) holder.current?.replaceChildren(canvas);
      } catch {
        // cancelled
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [doc, page, cssW, ratio]);

  return <div ref={holder} className="bg-white" style={{ width: cssW, height: cssH }} />;
}

/** Small picture of one page, drawn when it scrolls into view. */
function PageThumb({ doc, page, width }: { doc: PDFDocumentProxy; page: number; width: number }) {
  const holder = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [height, setHeight] = useState(Math.round(width * 0.75));

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!seen) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    (async () => {
      const p = await doc.getPage(page);
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      setHeight(Math.round((width * base.height) / base.width));
      const viewport = p.getViewport({ scale: (width / base.width) * Math.min(window.devicePixelRatio || 1, 2) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = "block h-full w-full";
      task = p.render({ canvas, viewport });
      try {
        await task.promise;
        if (!cancelled) holder.current?.replaceChildren(canvas);
      } catch {
        // cancelled
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [seen, doc, page, width]);

  return <div ref={holder} className="overflow-hidden rounded-sm bg-white ring-1 ring-black/10" style={{ width, height }} />;
}

/** The row (phones) or column (desktop) of page pictures. Pages with feedback show a count. */
export function PageStrip({
  doc,
  page,
  onPick,
  counts,
  vertical,
}: {
  doc: PDFDocumentProxy;
  page: number;
  onPick: (p: number) => void;
  counts: Record<number, number>;
  vertical?: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scroll only the strip itself (scrollIntoView would also scroll the whole page on phones).
    const box = list.current;
    const el = box?.querySelector<HTMLElement>(`[data-page="${page}"]`);
    if (!box || !el) return;
    if (vertical) {
      const top = el.offsetTop;
      if (top < box.scrollTop) box.scrollTop = top - 8;
      else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight + 8;
    } else {
      const left = el.offsetLeft;
      if (left < box.scrollLeft) box.scrollLeft = left - 8;
      else if (left + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = left + el.offsetWidth - box.clientWidth + 8;
    }
  }, [page, vertical]);
  const width = vertical ? 112 : 72;
  return (
    <div
      ref={list}
      className={`relative ${vertical ? "flex min-h-0 flex-col gap-1 overflow-y-auto p-2" : "flex gap-1.5 overflow-x-auto pb-1"}`}
      aria-label="Pages"
    >
      {Array.from({ length: doc.numPages }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          data-page={n}
          onClick={() => onPick(n)}
          aria-current={n === page ? "page" : undefined}
          className={`relative shrink-0 rounded-lg p-1.5 text-center transition ${n === page ? "bg-brand-50 ring-2 ring-brand-500" : "hover:bg-zinc-100"}`}
        >
          <PageThumb doc={doc} page={n} width={width} />
          <span className={`mt-1 block text-[11px] tabular-nums ${n === page ? "font-semibold text-brand-700" : "text-zinc-500"}`}>{n}</span>
          {!!counts[n] && (
            <span className="absolute right-0 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">
              {counts[n]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
