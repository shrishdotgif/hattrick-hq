"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ChevronRight, Folder, FolderOpen, FolderPlus, Link2, Paperclip, Trash2, Upload } from "lucide-react";
import {
  addClientLink, createClientFolder, deleteClientItem, requestClientUpload, saveClientFile, type Target,
} from "@/app/actions/portal-files";
import type { TaskFile, VaultFile, VaultFolder } from "@/lib/types";
import { droppedFiles, type DroppedFile } from "@/lib/dropped-files";
import { folderMaker, sendFile } from "@/lib/send-files";
import { LinkPrompt, NamePrompt, VaultIcon, openVaultItem } from "./client-vault";
import { DownloadIcon, Preview, fmtSize, prettyUrl } from "./task-files";
import { EmptyState } from "./empty-state";

/** Names of the client's people, by id, for "Added by". */
type Names = Record<string, string>;
type Tree = { folders: VaultFolder[]; files: VaultFile[] };

/** Uploading, adding and deleting, shared by a post's files and the Files page. */
function useAdding() {
  const router = useRouter();
  const [progress, setProgress] = useState<{ name: string; p: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function upload(list: DroppedFile[], targetFor: (dir: string) => Promise<Target>) {
    if (!list.length) return;
    const failed: string[] = [];
    setError(null);
    setProgress(list.map((d) => ({ name: d.file.name, p: 0 })));
    for (const [i, { file, dir }] of list.entries()) {
      try {
        const target = await targetFor(dir);
        const res = await requestClientUpload({ target, filename: file.name, size: file.size });
        if ("error" in res) throw new Error(res.error);
        await sendFile(res.url, file, (p) => setProgress((prev) => prev.map((x, j) => (j === i ? { ...x, p } : x))));
        const saved = await saveClientFile({ target, name: file.name, key: res.key, mime: file.type, size: file.size });
        if ("error" in saved) throw new Error(saved.error);
      } catch (e) {
        failed.push(`${file.name}: ${(e as Error).message}`);
      }
    }
    if (failed.length) setError(failed.join("\n"));
    setProgress([]);
    router.refresh();
  }

  function run(fn: () => Promise<{ error?: string } | { ok: true }>, after?: () => void) {
    setError(null);
    start(async () => {
      const r = await fn();
      if ("error" in r && r.error) setError(r.error);
      else after?.();
    });
  }
  return { progress, error, setError, pending, upload, run };
}

function Status({ progress, error }: { progress: { name: string; p: number }[]; error: string | null }) {
  if (!progress.length && !error) return null;
  return (
    <div className="space-y-2 border-b border-zinc-100 px-4 py-3 sm:px-5" aria-live="polite">
      {progress.map((p, i) => (
        <div key={i}>
          <div className="flex justify-between gap-3 text-xs text-zinc-600">
            <span className="truncate">Uploading {p.name}</span>
            <span className="tabular-nums">{Math.round(p.p * 100)}%</span>
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded bg-zinc-100">
            <div className="h-full rounded bg-brand-600 transition-all" style={{ width: `${p.p * 100}%` }} />
          </div>
        </div>
      ))}
      {error && <p className="whitespace-pre-line text-sm text-rose-600">{error}</p>}
    </div>
  );
}

function ItemRow({ file, by, onOpen, onDelete, pending }: { file: VaultFile; by?: string; onOpen: () => void; onDelete?: () => void; pending: boolean }) {
  return (
    <li className="group flex items-center gap-3 px-4 py-2.5 transition hover:bg-zinc-50 sm:px-5">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left" title={file.kind === "link" ? file.url! : "Open"}>
        <VaultIcon file={file} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-zinc-900 group-hover:underline">{file.name}</span>
          <span className="block truncate text-xs text-zinc-500">
            {[file.kind === "link" ? prettyUrl(file.url!) : fmtSize(file.size_bytes), `${by ? `Added by ${by}, ` : ""}${format(new Date(file.created_at), "d MMM yyyy")}`]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </button>
      {file.kind === "file" && (
        <a href={`/api/files/${file.id}?download`} className="icon-btn shrink-0" aria-label={`Download ${file.name}`} title="Download">
          <DownloadIcon />
        </a>
      )}
      {onDelete && (
        <button type="button" onClick={onDelete} disabled={pending} className="icon-btn shrink-0 hover:!bg-rose-50 hover:!text-rose-600" aria-label={`Delete ${file.name}`} title="Delete">
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

/** Drag and drop for a card. Off when nothing can be added. */
function useDrop(enabled: boolean, onFiles: (list: DroppedFile[]) => void, onEmpty: () => void) {
  const [drag, setDrag] = useState(false);
  if (!enabled) return { drag: false, handlers: {} };
  return {
    drag,
    handlers: {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDrag(true);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setDrag(false);
        const hadFiles = e.dataTransfer.types.includes("Files");
        droppedFiles(e.dataTransfer).then((list) => (list.length ? onFiles(list) : hadFiles && onEmpty()));
      },
    },
  };
}

function FilePicker({ input, onFiles }: { input: React.RefObject<HTMLInputElement | null>; onFiles: (list: DroppedFile[]) => void }) {
  return (
    <input
      ref={input}
      type="file"
      multiple
      className="hidden"
      onChange={(e) => {
        const list = [...(e.target.files ?? [])];
        e.target.value = "";
        onFiles(list.map((file) => ({ file, dir: "" })));
      }}
    />
  );
}

/** Files and links the client added to one of their posts. */
export function PostFiles({
  taskId, clientName, files, names, meId, open, preview = false,
}: {
  taskId: string;
  clientName: string;
  files: TaskFile[];
  names: Names;
  meId: string;
  /** False once the post is scheduled or published. */
  open: boolean;
  /** The team's Client view: shows the buttons, switched off. */
  preview?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [viewing, setViewing] = useState<VaultFile | null>(null);
  const [linking, setLinking] = useState(false);
  const { progress, error, setError, pending, upload, run } = useAdding();
  const target: Target = { taskId };
  const canAdd = open && !preview;
  const send = (list: DroppedFile[]) => upload(list, async () => target);
  const { drag, handlers } = useDrop(canAdd && !progress.length, send, () => setError("That folder is empty."));
  const items = files.map((f): VaultFile => ({ ...f, client_id: "", folder_id: null, kind: f.kind === "link" ? "link" : "file" }));
  // Nothing to show and nothing to add: leave the card out.
  if (!open && !items.length) return null;

  return (
    <section className={`card ${drag ? "ring-2 ring-brand-400" : ""}`} {...handlers}>
      <div className="card-header">
        <h2 className="card-title min-w-0">
          <Paperclip className="shrink-0" /> <span className="truncate">{clientName} files</span>
          {items.length > 0 && <span className="count bg-zinc-100 text-zinc-600">{items.length}</span>}
        </h2>
        <span className="hidden shrink-0 text-xs text-zinc-500 sm:inline">For the Hattrick team</span>
      </div>
      <Status progress={progress} error={error} />
      {items.length > 0 && (
        <ul className="divide-y divide-zinc-100">
          {items.map((f) => (
            <ItemRow
              key={f.id}
              file={f}
              by={whoAdded(f, names, meId)}
              pending={pending}
              onOpen={() => openVaultItem(f, setViewing)}
              onDelete={
                canAdd && f.created_by === meId
                  ? () => confirm(`Delete “${f.name}”?`) && run(() => deleteClientItem({ type: "task_file", id: f.id }))
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {open && (
        <div className={`p-4 sm:px-5 ${items.length ? "border-t border-zinc-100" : ""}`}>
          <div className={`rounded-lg border border-dashed p-3 text-center ${drag ? "border-brand-400 bg-brand-50" : "border-zinc-300 bg-zinc-50/50"}`}>
            {!items.length && <p className="mb-2.5 text-sm text-zinc-600">Share photos, footage, references or anything the team needs for this post.</p>}
            <div className="flex justify-center gap-2">
              <button type="button" className="btn btn-sm flex-1 sm:flex-none" disabled={!canAdd || progress.length > 0} onClick={() => input.current?.click()}>
                <Upload className="h-4 w-4" /> Upload files
              </button>
              <button type="button" className="btn-secondary btn-sm flex-1 sm:flex-none" disabled={!canAdd} onClick={() => setLinking(true)}>
                <Link2 className="h-4 w-4" /> Add a link
              </button>
            </div>
            <p className="mt-2 hidden text-xs text-zinc-500 sm:block">or drop files here, up to 5 GB each</p>
            <FilePicker input={input} onFiles={send} />
          </div>
        </div>
      )}
      {linking && (
        <LinkPrompt
          pending={pending}
          error={error}
          onClose={() => setLinking(false)}
          onSave={(url, name) => run(() => addClientLink({ target, url, name }), () => setLinking(false))}
        />
      )}
      {viewing && <Preview file={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}

const whoAdded = (f: { created_by: string | null }, names: Names, meId: string) =>
  f.created_by && f.created_by === meId ? "you" : f.created_by ? names[f.created_by] : undefined;

/** The portal's Files page for one client: what they uploaded, and what the team shared with them. */
export function PortalFiles({
  clientId, clientName, uploads, shared, names, meId, preview = false,
}: {
  clientId: string;
  clientName: string;
  uploads: Tree;
  shared: Tree;
  names: Names;
  meId: string;
  preview?: boolean;
}) {
  return (
    <div className="space-y-6">
      <FileTree title={`${clientName} uploads`} tree={uploads} names={names} meId={meId} addTo={{ clientId, off: preview }} />
      <FileTree title="Shared by Hattrick" tree={shared} names={{}} meId="" />
    </div>
  );
}

function FileTree({
  title, tree, names, meId, addTo,
}: { title: string; tree: Tree; names: Names; meId: string; addTo?: { clientId: string; off: boolean } }) {
  const { folders, files } = tree;
  const input = useRef<HTMLInputElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const [viewing, setViewing] = useState<VaultFile | null>(null);
  const [prompt, setPrompt] = useState<"folder" | "link" | null>(null);
  const { progress, error, setError, pending, upload, run } = useAdding();
  const byId = new Map(folders.map((f) => [f.id, f]));
  const current = at && byId.has(at) ? at : null;
  const crumbs: VaultFolder[] = [];
  for (let f = current ? byId.get(current) : undefined, n = 0; f && n < 20; f = f.parent_id ? byId.get(f.parent_id) : undefined, n++) crumbs.unshift(f);
  const hereFolders = folders.filter((f) => f.parent_id === current);
  const hereFiles = files.filter((f) => f.folder_id === current);
  const countIn = (id: string) => files.filter((f) => f.folder_id === id).length + folders.filter((f) => f.parent_id === id).length;
  const clientId = addTo?.clientId ?? "";
  const canAdd = !!addTo && !addTo.off;
  const canDelete = (by: string | null) => canAdd && by === meId;

  function send(list: DroppedFile[]) {
    const folderFor = folderMaker(folders, current, (parentId, name) => createClientFolder({ clientId, parentId, name }) as Promise<{ id: string } | { error: string }>);
    return upload(list, async (dir) => ({ clientId, folderId: await folderFor(dir) }));
  }
  const { drag, handlers } = useDrop(canAdd && !progress.length, send, () => setError("That folder is empty."));

  return (
    <section className={`card relative ${drag ? "ring-2 ring-brand-400" : ""}`} {...handlers}>
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-4 py-3 sm:px-5">
        <h2 className="flex min-w-0 flex-1 items-center gap-0.5 text-sm font-semibold">
          <button type="button" onClick={() => setAt(null)} disabled={!current} className={`truncate py-1 ${current ? "text-zinc-500 hover:text-zinc-900" : "text-zinc-900"}`}>
            {title}
          </button>
          {crumbs.map((c, i) => (
            <span key={c.id} className="flex min-w-0 items-center gap-0.5">
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
              <button type="button" onClick={() => setAt(c.id)} className={`truncate py-1 ${i === crumbs.length - 1 ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-900"}`}>
                {c.name}
              </button>
            </span>
          ))}
        </h2>
        {addTo ? (
          <div className="flex w-full gap-2 sm:w-auto">
            <button type="button" className="btn-secondary btn-sm flex-1 sm:flex-none" disabled={!canAdd} onClick={() => setPrompt("folder")}>
              <FolderPlus className="h-4 w-4" /> Folder
            </button>
            <button type="button" className="btn-secondary btn-sm flex-1 sm:flex-none" disabled={!canAdd} onClick={() => setPrompt("link")}>
              <Link2 className="h-4 w-4" /> Link
            </button>
            <button type="button" className="btn btn-sm flex-1 sm:flex-none" disabled={!canAdd || progress.length > 0} onClick={() => input.current?.click()}>
              <Upload className="h-4 w-4" /> Upload
            </button>
            <FilePicker input={input} onFiles={send} />
          </div>
        ) : (
          <span className="shrink-0 text-xs text-zinc-500">View and download</span>
        )}
      </div>
      <Status progress={progress} error={error} />
      {!hereFolders.length && !hereFiles.length ? (
        <EmptyState icon={FolderOpen} title={current ? "This folder is empty" : addTo ? "Nothing uploaded yet" : "Nothing shared yet"} compact>
          {addTo ? "Drop files here, or use Upload. The Hattrick team is told when you add something." : "Files the Hattrick team shares with you will show here."}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {hereFolders.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-zinc-50 sm:px-5">
              <button type="button" onClick={() => setAt(f.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-amber-50 text-amber-600">
                  <Folder className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-zinc-900">{f.name}</span>
                  <span className="text-xs text-zinc-500">
                    {countIn(f.id)} {countIn(f.id) === 1 ? "item" : "items"}
                  </span>
                </span>
              </button>
              {countIn(f.id) > 0 ? (
                <a href={`/api/files/zip?folder=${f.id}`} download className="icon-btn shrink-0" aria-label={`Download ${f.name} as a zip`} title="Download folder (.zip)">
                  <DownloadIcon />
                </a>
              ) : (
                f.from_client && canDelete(f.created_by) && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => deleteClientItem({ type: "folder", id: f.id }))}
                    className="icon-btn shrink-0 hover:!bg-rose-50 hover:!text-rose-600"
                    aria-label={`Delete ${f.name}`}
                    title="Delete empty folder"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )
              )}
            </li>
          ))}
          {hereFiles.map((f) => (
            <ItemRow
              key={f.id}
              file={f}
              by={whoAdded(f, names, meId)}
              pending={pending}
              onOpen={() => openVaultItem(f, setViewing)}
              onDelete={
                f.from_client && canDelete(f.created_by)
                  ? () => confirm(`Delete “${f.name}”?`) && run(() => deleteClientItem({ type: "vault_file", id: f.id }))
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {prompt === "folder" && (
        <NamePrompt
          title={current ? `New folder in ${crumbs.at(-1)?.name}` : "New folder"}
          label="Folder name"
          pending={pending}
          onClose={() => setPrompt(null)}
          onSave={(name) => run(() => createClientFolder({ clientId, parentId: current, name }), () => setPrompt(null))}
        />
      )}
      {prompt === "link" && (
        <LinkPrompt
          pending={pending}
          error={error}
          onClose={() => setPrompt(null)}
          onSave={(url, name) => run(() => addClientLink({ target: { clientId, folderId: current }, url, name }), () => setPrompt(null))}
        />
      )}
      {viewing && <Preview file={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}
