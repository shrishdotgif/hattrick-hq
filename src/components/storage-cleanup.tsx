"use client";

import { useState } from "react";
import { Search, Trash2 } from "lucide-react";
import { deleteLeftoverFiles, findLeftoverFiles, type LeftoverFile } from "@/app/actions/storage";
import { fmtDate } from "@/lib/dates";
import { fmtSize } from "./task-files";

const total = (files: LeftoverFile[]) => files.reduce((n, f) => n + f.size, 0);
const count = (n: number, one: string) => `${n.toLocaleString("en-IN")} ${one}${n === 1 ? "" : "s"}`;

/** Team & clients > Storage (admins only): find files that deleted tasks left behind, look, then delete. */
export function StorageCleanup() {
  const [files, setFiles] = useState<LeftoverFile[] | null>(null);
  const [busy, setBusy] = useState<"find" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const groups = new Map<string, LeftoverFile[]>();
  for (const f of files ?? []) {
    const id = f.key.split("/")[1];
    groups.set(id, [...(groups.get(id) ?? []), f]);
  }

  async function find() {
    setBusy("find");
    setError(null);
    setMessage(null);
    try {
      const r = await findLeftoverFiles();
      if ("error" in r) setError(r.error);
      else setFiles(r.files);
    } catch {
      setError("The check didn't finish. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function removeAll() {
    if (!files?.length) return;
    if (!confirm(`Permanently delete ${count(files.length, "file")} (${fmtSize(total(files)) || "0 B"})? This can't be undone.`)) return;
    setBusy("delete");
    setError(null);
    let left = files;
    let removed = 0;
    let failed = 0;
    try {
      // One task at a time, so the list shrinks as it goes and a dropped connection loses nothing.
      for (const [id, group] of groups) {
        const r = await deleteLeftoverFiles(id, group.map((f) => f.key));
        if ("error" in r) throw new Error(r.error);
        const gone = new Set(r.deleted);
        left = left.filter((f) => !gone.has(f.key));
        removed += gone.size;
        failed += r.failed;
        setFiles(left);
      }
      if (failed) setError(`${count(failed, "file")} couldn't be deleted. Check again to retry.`);
      else if (left.length) setError(`${count(left.length, "file")} skipped: already gone or in use now. Check again to refresh the list.`);
    } catch (e) {
      setError(`Stopped early: ${(e as Error).message}`);
    } finally {
      setMessage(`Deleted ${count(removed, "file")}.`);
      setBusy(null);
    }
  }

  return (
    <section className="card max-w-3xl">
      <div className="space-y-3 p-5">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">Leftover files from deleted tasks</h2>
          <p className="mt-0.5 text-sm text-zinc-500">
            Finds uploads still in storage whose task has been deleted. Vault files and anything still in use are never listed. Nothing is deleted until you confirm.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-secondary" disabled={!!busy} onClick={find}>
            <Search className="h-4 w-4" /> {busy === "find" ? "Checking…" : files ? "Check again" : "Check for leftover files"}
          </button>
          {!!files?.length && (
            <button type="button" className="btn-danger" disabled={!!busy} onClick={removeAll}>
              <Trash2 className="h-4 w-4" /> {busy === "delete" ? "Deleting…" : `Delete all ${count(files.length, "file")}`}
            </button>
          )}
        </div>
        <div aria-live="polite" className="space-y-1 text-sm">
          {message && <p className="text-emerald-700">{message}</p>}
          {error && <p className="text-rose-600">{error}</p>}
          {files && !files.length && !message && !error && <p className="text-zinc-600">No leftover files. Storage is clean.</p>}
          {!!files?.length && (
            <p className="text-zinc-700">
              {count(files.length, "file")} from {count(groups.size, "deleted task")}, {fmtSize(total(files)) || "0 B"} in total.
            </p>
          )}
        </div>
      </div>
      {[...groups].map(([id, group], i) => (
        <details key={id} className="border-t border-zinc-100 px-5 py-3 text-sm" open={groups.size <= 5}>
          <summary className="cursor-pointer text-zinc-800">
            <span className="font-medium">Deleted task {i + 1}</span>
            <span className="text-zinc-500"> · {count(group.length, "file")} · {fmtSize(total(group)) || "0 B"}</span>
          </summary>
          <ul className="mt-2 space-y-1.5">
            {group.map((f) => (
              <li key={f.key} className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate text-zinc-700" title={f.name}>{f.name}</span>
                <span className="shrink-0 text-xs text-zinc-500">
                  {fmtSize(f.size) || "0 B"}
                  {f.modified && ` · ${fmtDate(f.modified.slice(0, 10), "d MMM yyyy")}`}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
