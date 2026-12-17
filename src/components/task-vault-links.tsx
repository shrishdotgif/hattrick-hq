"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronRight, Folder, FolderOpen, Link2, Search, X } from "lucide-react";
import { linkVaultFiles, listVault, unlinkVaultFile } from "@/app/actions/vault";
import type { VaultFile, VaultFolder } from "@/lib/types";
import { DownloadIcon, Preview, fmtSize } from "./task-files";
import { VaultIcon, folderPath, openVaultItem } from "./client-vault";

/** Files from the client's vault linked onto this task: saved once, used on any number of tasks. */
export function TaskVaultLinks({ taskId, clientId, files, canEdit }: { taskId: string; clientId: string; files: VaultFile[]; canEdit: boolean }) {
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState<VaultFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <FolderOpen /> From client vault
          {files.length > 0 && <span className="count bg-zinc-100 text-zinc-600">{files.length}</span>}
        </h2>
        <div className="flex items-center gap-1.5">
          <Link href={`/clients/${clientId}?view=files`} className="btn-ghost btn-sm">
            Open vault
          </Link>
          {canEdit && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setPicking(true)}>
              <Link2 className="h-3.5 w-3.5" /> Link files
            </button>
          )}
        </div>
      </div>
      <div className="p-4 sm:px-5">
        {files.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Brand kits, logos and fonts saved in the client&apos;s vault can be linked here instead of uploaded again. Team only.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {files.map((f) => (
              <li key={f.id} className="group flex items-center gap-2.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-2 text-sm shadow-xs transition hover:border-zinc-300">
                <button type="button" onClick={() => openVaultItem(f, setPreview)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left" title={f.kind === "link" ? f.url! : "Open"}>
                  <VaultIcon file={f} size={32} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-zinc-900 group-hover:underline">{f.name}</span>
                    <span className="block truncate text-xs text-zinc-500">
                      {f.kind === "link" ? f.url!.replace(/^https?:\/\/(www\.)?/, "") : fmtSize(f.size_bytes)}
                    </span>
                  </span>
                </button>
                {f.kind === "file" && (
                  <a href={`/api/files/${f.id}?download`} className="shrink-0 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900" aria-label={`Download ${f.name}`} title="Download">
                    <DownloadIcon />
                  </a>
                )}
                {canEdit && (
                  <button
                    type="button"
                    disabled={pending}
                    className="shrink-0 rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                    aria-label={`Unlink ${f.name}`}
                    title="Unlink from this task (stays in the vault)"
                    onClick={() =>
                      start(async () => {
                        setError(null);
                        const r = await unlinkVaultFile({ taskId, fileId: f.id });
                        if ("error" in r && r.error) setError(r.error);
                      })
                    }
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
      </div>
      {picking && <VaultPicker taskId={taskId} clientId={clientId} linked={new Set(files.map((f) => f.id))} onClose={() => setPicking(false)} />}
      {preview && <Preview file={preview} onClose={() => setPreview(null)} />}
    </section>
  );
}

function VaultPicker({ taskId, clientId, linked, onClose }: { taskId: string; clientId: string; linked: Set<string>; onClose: () => void }) {
  const [data, setData] = useState<{ folders: VaultFolder[]; files: VaultFile[] } | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    listVault(clientId).then((r) => {
      if (!live) return;
      if ("error" in r) setError(r.error ?? "Couldn't open the vault");
      else setData(r);
    });
    return () => {
      live = false;
    };
  }, [clientId]);

  useEffect(() => {
    // Capture Esc so it closes the picker, not the task pop-up behind it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const folders = data?.folders ?? [];
  const q = query.trim().toLowerCase();
  const shownFolders = q ? [] : folders.filter((f) => f.parent_id === folder);
  const shownFiles = (data?.files ?? []).filter((f) => (q ? f.name.toLowerCase().includes(q) : f.folder_id === folder));
  const crumbs = folder ? folderPath(folders, folder).split(" / ") : [];
  const parentOf = (id: string | null) => folders.find((f) => f.id === id)?.parent_id ?? null;

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-zinc-950/40 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Link files from the client vault">
      <div className="card flex max-h-[85vh] w-full max-w-lg flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-3 border-b border-zinc-100 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-zinc-900">Link files from the vault</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          <label className="relative block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all folders" className="input !py-1.5 !pl-8" />
          </label>
          {!q && (
            <nav className="flex flex-wrap items-center gap-0.5 text-sm">
              <button type="button" onClick={() => setFolder(null)} className={`rounded px-1 font-medium ${folder ? "text-zinc-500 hover:text-zinc-900" : "text-zinc-900"}`}>
                All files
              </button>
              {crumbs.map((c, i) => (
                <span key={i} className="flex items-center gap-0.5">
                  <ChevronRight className="h-3.5 w-3.5 text-zinc-300" />
                  {i === crumbs.length - 1 ? (
                    <span className="px-1 font-medium text-zinc-900">{c}</span>
                  ) : (
                    <button
                      type="button"
                      className="rounded px-1 font-medium text-zinc-500 hover:text-zinc-900"
                      onClick={() => {
                        let at = folder;
                        for (let k = crumbs.length - 1; k > i; k--) at = parentOf(at);
                        setFolder(at);
                      }}
                    >
                      {c}
                    </button>
                  )}
                </span>
              ))}
            </nav>
          )}
        </div>

        <div className="min-h-40 flex-1 overflow-y-auto">
          {!data && !error && <p className="p-5 text-sm text-zinc-500">Loading the vault…</p>}
          {error && <p className="p-5 text-sm text-rose-600">{error}</p>}
          {data && shownFolders.length === 0 && shownFiles.length === 0 && (
            <div className="p-5 text-sm text-zinc-500">
              {q ? "Nothing matches." : data.files.length ? "This folder is empty." : "Nothing in this client's vault yet."}{" "}
              <Link href={`/clients/${clientId}?view=files`} className="font-medium text-brand-700 hover:underline">
                Open the vault
              </Link>{" "}
              to add files.
            </div>
          )}
          <ul className="divide-y divide-zinc-100">
            {shownFolders.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => setFolder(f.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-zinc-50">
                  <span className="grid h-8 w-8 place-items-center rounded-md bg-amber-50 text-amber-600">
                    <Folder className="h-4 w-4" />
                  </span>
                  <span className="flex-1 truncate font-medium text-zinc-900">{f.name}</span>
                  <ChevronRight className="h-4 w-4 text-zinc-300" />
                </button>
              </li>
            ))}
            {shownFiles.map((f) => {
              const already = linked.has(f.id);
              return (
                <li key={f.id}>
                  <label className={`flex items-center gap-3 px-4 py-2.5 text-sm ${already ? "opacity-60" : "cursor-pointer hover:bg-zinc-50"}`}>
                    <input type="checkbox" checked={already || picked.has(f.id)} disabled={already} onChange={() => toggle(f.id)} className="h-4 w-4" />
                    <VaultIcon file={f} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-zinc-900">{f.name}</span>
                      <span className="block truncate text-xs text-zinc-500">
                        {already
                          ? "Already linked"
                          : [q && folderPath(folders, f.folder_id), f.kind === "link" ? "Link" : fmtSize(f.size_bytes)].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-zinc-100 p-4">
          <span className="text-sm text-zinc-500">{picked.size ? `${picked.size} selected` : "Pick files or links"}</span>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
            <button
              type="button"
              className="btn"
              disabled={!picked.size || pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await linkVaultFiles({ taskId, fileIds: [...picked] });
                  if ("error" in r && r.error) setError(r.error);
                  else onClose();
                })
              }
            >
              {pending ? "Linking…" : `Link ${picked.size || ""}`.trim()}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
