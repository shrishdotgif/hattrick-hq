"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { diagnoseUpload, finalizeUpload, requestUpload } from "@/app/actions/assets";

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
  label = "Upload images or videos",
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
        const res = await requestUpload({ taskId, filename: file.name, mime: file.type, size: file.size });
        if ("error" in res) throw new Error(res.error);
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
          mime: file.type,
          size: file.size,
          fps,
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
        accept="image/*,video/*"
        multiple={!assetId}
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) upload(files);
        }}
      />
      {compact ? (
        <button className="btn-secondary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? `Uploading ${Math.round((progress[0]?.p ?? 0) * 100)}%` : label}
        </button>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const files = [...e.dataTransfer.files].filter((f) => /^(image|video)\//.test(f.type));
            if (files.length) upload(files);
          }}
          className={`rounded-xl border-2 border-dashed p-5 text-center text-sm ${drag ? "border-indigo-400 bg-indigo-50" : "border-zinc-200"}`}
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
                    <div className="h-full bg-zinc-900 transition-all" style={{ width: `${p.p * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <button type="button" className="btn-secondary" onClick={() => input.current?.click()}>
                {label}
              </button>
              <p className="mt-2 text-xs text-zinc-500">
                or drag files here · videos at{" "}
                <select value={fps} onChange={(e) => setFps(Number(e.target.value))} className="rounded border border-zinc-200 bg-white px-1">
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
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
