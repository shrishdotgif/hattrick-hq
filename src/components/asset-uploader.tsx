"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud } from "lucide-react";
import { diagnoseUpload, finalizeUpload, requestUpload } from "@/app/actions/assets";
import { droppedFiles } from "@/lib/dropped-files";
import { isPdf } from "@/lib/pdf";

/** Files that can be a deliverable: images, videos and PDFs. */
export const isDeliverable = (f: File) => /^(image|video)\//.test(f.type) || isPdf(f);

export const BLOCKED = "Upload failed. Check the storage bucket's CORS settings.";

export function putWithProgress(url: string, file: File, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error(BLOCKED));
    // Send the bytes without a Content-Type header so the bucket's CORS check stays simple.
    xhr.send(file.slice(0, file.size, ""));
  });
}

export function AssetUploader({
  taskId,
  assetId,
  label = "Upload images, videos or PDFs",
  compact,
}: {
  taskId: string;
  assetId?: string;
  label?: string;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [progress, setProgress] = useState<{ name: string; p: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState(30);
  const [drag, setDrag] = useState(false);

  async function upload(files: File[]) {
    setError(null);
    const list = assetId ? files.slice(0, 1) : files;
    setProgress(list.map((f) => ({ name: f.name, p: 0 })));
    for (const [i, file] of list.entries()) {
      try {
        const pdf = isPdf(file);
        const mime = pdf ? "application/pdf" : file.type;
        const res = await requestUpload({ taskId, filename: file.name, mime, size: file.size });
        if ("error" in res) throw new Error(res.error);
        // PDFs: count the pages and upload a picture of page 1 for the tile. If this fails
        // (a damaged or password-protected PDF) the file still uploads, just without a picture.
        let pageCount: number | null = null;
        let thumbKey: string | null = null;
        if (pdf) {
          try {
            const { pages, cover } = await (await import("@/lib/pdf")).pdfCover(file);
            pageCount = pages;
            if (cover) {
              const ext = cover.type === "image/webp" ? "webp" : "jpg";
              const t = await requestUpload({ taskId, filename: `page1.${ext}`, mime: cover.type, size: cover.size });
              if (!("error" in t)) {
                await putWithProgress(t.url, new File([cover], `page1.${ext}`), () => {});
                thumbKey = t.key;
              }
            }
          } catch {
            // keep going without a cover
          }
        }
        try {
          await putWithProgress(res.url, file, (p) =>
            setProgress((prev) => prev.map((x, j) => (j === i ? { ...x, p } : x))),
          );
        } catch (e) {
          if ((e as Error).message !== BLOCKED) throw e;
          const why = await diagnoseUpload({ url: res.url, mime: file.type }).catch(() => null);
          throw new Error(why?.message ? `Upload failed. ${why.message}` : BLOCKED);
        }
        const done = await finalizeUpload({
          taskId,
          assetId: assetId ?? null,
          title: file.name.replace(/\.[^.]+$/, ""),
          key: res.key,
          mime,
          size: file.size,
          fps,
          pageCount,
          thumbKey,
        });
        if ("error" in done) throw new Error(done.error);
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      }
    }
    setProgress([]);
    router.refresh();
  }

  const busy = progress.length > 0;
  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="image/*,video/*,application/pdf,.pdf"
        multiple={!assetId}
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) upload(files);
        }}
      />
      {compact ? (
        <button className="btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}>
          <UploadCloud className="h-3.5 w-3.5" />
          {busy ? `Uploading ${Math.round((progress[0]?.p ?? 0) * 100)}%` : label}
        </button>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDrag(false);
            const dropped = (await droppedFiles(e.dataTransfer)).map((d) => d.file);
            const files = dropped.filter(isDeliverable);
            if (files.length) upload(files);
            if (files.length < dropped.length)
              setError(`${files.length ? "Some files were skipped. " : ""}Only images, videos and PDFs can be deliverables. Put other files under Files & links.`);
          }}
          className={`rounded-xl border-2 border-dashed p-6 text-center text-sm transition ${drag ? "border-brand-400 bg-brand-50/70" : "border-zinc-200 bg-zinc-50/50 hover:border-zinc-300"}`}
        >
          {busy ? (
            <div className="space-y-2 text-left">
              {progress.map((p) => (
                <div key={p.name}>
                  <div className="flex justify-between text-xs">
                    <span className="truncate">{p.name}</span>
                    <span>{Math.round(p.p * 100)}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded bg-zinc-100">
                    <div className="h-full rounded bg-brand-600 transition-all" style={{ width: `${p.p * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <span className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-white text-brand-600 shadow-xs ring-1 ring-zinc-200/80">
                <UploadCloud className="h-5 w-5" />
              </span>
              <button type="button" className="btn-secondary" onClick={() => input.current?.click()}>
                {label}
              </button>
              <p className="mt-2 text-xs text-zinc-500">
                or drag files here · PDFs up to 200 MB · videos at{" "}
                <select value={fps} onChange={(e) => setFps(Number(e.target.value))} className="select rounded-md border border-zinc-200 bg-white py-0.5 pl-1.5 text-xs">
                  {[23.976, 24, 25, 29.97, 30, 50, 59.94, 60].map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>{" "}
                fps
              </p>
            </>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
