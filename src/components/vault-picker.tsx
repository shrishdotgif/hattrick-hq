"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronRight, Folder, Search, X } from "lucide-react";
import { linkVaultFiles, listVault } from "@/app/actions/vault";
import type { VaultFile, VaultFolder } from "@/lib/types";
import { fmtSize } from "./task-files";
import { VaultIcon, folderPath } from "./client-vault";

type Section = "client" | "attachment" | "link";
const TITLES: Record<Section, string> = { client: "Client files", attachment: "Attachments", link: "Links" };

/**
 * Pick files (or, for Links, saved links) from the client's vault to link onto a task, or tick a whole
 * folder to link it live: the task then shows whatever is in that folder, including files added later.
 * Nothing is uploaded again.
 */
export function VaultPicker({
  taskId, clientId, section, linked, linkedFolders = new Set(), onClose,
}: { taskId: string; clientId: string; section: Section; linked: Set<string>; linkedFolders?: Set<string>; onClose: () => void }) {
  const [data, setData] = useState<{ folders: VaultFolder[]; files: VaultFile[] } | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pickedFolders, setPickedFolders] = useState<Set<string>>(new Set());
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
  const shownFolders = q ? folders.filter((f) => f.name.toLowerCase().includes(q)) : folders.filter((f) => f.parent_id === folder);
  const wanted = (data?.files ?? []).filter((f) => (section === "link") === (f.kind === "link"));
  const shownFiles = wanted.filter((f) => (q ? f.name.toLowerCase().includes(q) : f.folder_id === folder));
  const crumbs = folder ? folderPath(folders, folder).split(" / ") : [];
  const parentOf = (id: string | null) => folders.find((f) => f.id === id)?.parent_id ?? null;

  /** The linked or ticked folder that already brings this folder (or one above it) onto the task. */
  const coveredBy = (id: string | null, skipSelf = false): { name: string; linked: boolean } | null => {
    for (let at = id, n = 0; at && n < 20; at = parentOf(at), n++) {
      if (skipSelf && at === id) continue;
      if (linkedFolders.has(at) || pickedFolders.has(at)) return { name: folders.find((f) => f.id === at)?.name ?? "folder", linked: linkedFolders.has(at) };
    }
    return null;
  };
  // Files or folders ticked inside a folder that is also ticked come along with it.
  const fileIds = [...picked].filter((id) => !coveredBy((data?.files ?? []).find((f) => f.id === id)?.folder_id ?? null));
  const folderIds = [...pickedFolders].filter((id) => !coveredBy(id, true));
  const count = fileIds.length + folderIds.length;
  const toggleFolder = (id: string) =>
    setPickedFolders((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-zinc-950/40 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Add from the client vault">
      <div className="card flex max-h-[85vh] w-full max-w-lg flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-3 border-b border-zinc-100 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-zinc-900">Add to {TITLES[section]} from the client vault</h2>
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
              {q ? "Nothing matches." : wanted.length ? (section === "link" ? "No saved links in this folder." : "No files in this folder.") : (section === "link" ? "No links saved in this client's vault yet." : "Nothing in this client's vault yet.")}{" "}
              <Link href={`/clients/${clientId}?view=files`} className="font-medium text-brand-700 hover:underline">
                Open the vault
              </Link>{" "}
              to add files.
            </div>
          )}
          <ul className="divide-y divide-zinc-100">
            {shownFolders.map((f) => {
              const already = linkedFolders.has(f.id);
              const above = coveredBy(f.id, true);
              const ticked = pickedFolders.has(f.id);
              const inside = (data?.files ?? []).filter((x) => x.folder_id === f.id).length + folders.filter((x) => x.parent_id === f.id).length;
              const note = already
                ? "Already on this task"
                : above
                  ? `Comes with ${above.name}`
                  : ticked
                    ? "Whole folder, including files added later"
                    : [q && folderPath(folders, f.parent_id), inside ? `${inside} item${inside === 1 ? "" : "s"}` : "Empty"].filter(Boolean).join(" · ");
              return (
                <li key={f.id} className={`flex items-center text-sm ${already || above ? "" : "hover:bg-zinc-50"}`}>
                  <label className={`flex items-center py-2.5 pl-4 pr-3 ${already || above ? "opacity-60" : "cursor-pointer"}`} title={already || above ? undefined : "Link the whole folder"}>
                    <input
                      type="checkbox"
                      checked={already || !!above || ticked}
                      disabled={already || !!above}
                      onChange={() => toggleFolder(f.id)}
                      className="h-4 w-4"
                      aria-label={`Link the whole ${f.name} folder`}
                    />
                  </label>
                  <button type="button" onClick={() => { setQuery(""); setFolder(f.id); }} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-4 text-left" title="Open folder">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-amber-50 text-amber-600">
                      <Folder className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-zinc-900">{f.name}</span>
                      <span className={`block truncate text-xs ${ticked && !above ? "text-brand-700" : "text-zinc-500"}`}>{note}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300" />
                  </button>
                </li>
              );
            })}
            {shownFiles.map((f) => {
              const above = coveredBy(f.folder_id);
              const already = linked.has(f.id) || !!above;
              return (
                <li key={f.id}>
                  <label className={`flex items-center gap-3 px-4 py-2.5 text-sm ${already ? "opacity-60" : "cursor-pointer hover:bg-zinc-50"}`}>
                    <input type="checkbox" checked={already || picked.has(f.id)} disabled={already} onChange={() => toggle(f.id)} className="h-4 w-4" />
                    <VaultIcon file={f} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-zinc-900">{f.name}</span>
                      <span className="block truncate text-xs text-zinc-500">
                        {above
                          ? above.linked ? `On this task with ${above.name}` : `Comes with ${above.name}`
                          : already
                          ? "Already on this task"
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
          <span className="text-sm text-zinc-500">
            {count ? `${count} selected` : section === "link" ? "Pick links or a whole folder" : "Pick files or a whole folder"}
          </span>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
            <button
              type="button"
              className="btn"
              disabled={!count || pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await linkVaultFiles({ taskId, fileIds, folderIds, section });
                  if ("error" in r && r.error) setError(r.error);
                  else onClose();
                })
              }
            >
              {pending ? "Adding…" : count ? `Add ${count}` : "Add"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
