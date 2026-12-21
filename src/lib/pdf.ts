"use client";

// PDF.js, loaded only when a PDF is on screen (or being uploaded), so other pages stay light.
// The "legacy" build also runs on older iPhones and Android browsers.
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist/types/src/display/api";

export type { PDFDocumentProxy, PDFPageProxy };

export const PDF_MIME = "application/pdf";
export const isPdf = (f: { type: string; name: string }) => f.type === PDF_MIME || /\.pdf$/i.test(f.name);

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let lib: Promise<PdfJs> | null = null;

function pdfjs() {
  if (!lib) {
    lib = import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      return m;
    });
  }
  return lib;
}

/**
 * Open a PDF from a URL or from bytes. The file is fetched in one plain GET (no byte ranges),
 * so the storage bucket's CORS rules need nothing beyond the GET they already allow.
 */
export async function openPdf(src: string | ArrayBuffer): Promise<{ doc: PDFDocumentProxy; close: () => Promise<void> }> {
  const m = await pdfjs();
  const task = m.getDocument({
    ...(typeof src === "string" ? { url: src } : { data: new Uint8Array(src) }),
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
  });
  return { doc: await task.promise, close: () => task.destroy() };
}

/** Draw a page into a canvas at a CSS width, sharp on high-density screens. Returns the CSS height. */
export async function drawPage(page: PDFPageProxy, canvas: HTMLCanvasElement, cssWidth: number) {
  const base = page.getViewport({ scale: 1 });
  const scale = cssWidth / base.width;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const viewport = page.getViewport({ scale: scale * dpr });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${(base.height * scale).toFixed(2)}px`;
  const task = page.render({ canvas, viewport });
  await task.promise;
  return base.height * scale;
}

/** Page count and a picture of page 1 (WebP, or JPEG where WebP isn't supported), made before uploading. */
export async function pdfCover(file: File, width = 640): Promise<{ pages: number; cover: Blob | null }> {
  const { doc, close } = await openPdf(await file.arrayBuffer());
  try {
    const page = await doc.getPage(1);
    const canvas = document.createElement("canvas");
    // Paint white first: pages with no background would otherwise come out transparent/black.
    await drawPageOnWhite(page, canvas, width);
    const toBlob = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.82));
    const webp = await toBlob("image/webp");
    const cover = webp?.type === "image/webp" ? webp : await toBlob("image/jpeg");
    return { pages: doc.numPages, cover };
  } catch {
    return { pages: doc.numPages, cover: null };
  } finally {
    void close();
  }
}

async function drawPageOnWhite(page: PDFPageProxy, canvas: HTMLCanvasElement, width: number) {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / base.width });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas: null, canvasContext: ctx, viewport }).promise;
}
