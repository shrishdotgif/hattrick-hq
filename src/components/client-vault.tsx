"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { CalendarCheck, ChevronRight, ExternalLink, Eye, EyeOff, Folder, FolderInput, FolderOpen, FolderPlus, Link2, Lock, MoreHorizontal, Pencil, Search, Trash2, Upload } from "lucide-react";
import {
  addVaultLink, createVaultFolder, deleteVaultFile, deleteVaultFolder, moveVaultItem, renameVaultItem, requestVaultUpload, saveVaultFile, shareVaultItem,
} from "@/app/actions/vault";
import type { FiledPost, VaultFile, VaultFolder } from "@/lib/types";
import { droppedFiles, type DroppedFile } from "@/lib/dropped-files";
import { folderMaker, sendFile } from "@/lib/send-files";
import { fileOpen, openFolders } from "@/lib/vault-share";
import { DownloadIcon, Preview, ext, fmtSize, previewKind } from "./task-files";
import { EmptyState } from "./empty-state";
import { StatusBadge } from "./workflow-badges";
import { useWorkflow } from "./workflow-provider";

/** "Brand / Logos" for a folder id ("" for the top level). */
export function folderPath(folders: VaultFolder[], id: string | null) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  for (let at = id ? byId.get(id) : undefined, n = 0; at && n < 20; at = at.parent_id ? byId.get(at.parent_id) : undefined, n++) {
    parts.unshift(at.name);
  }
  return parts.join(" / ");
}

/** Small thumbnail or file-type badge. */
export function VaultIcon({ file, size = 36 }: { file: VaultFile; size?: number }) {
  if (file.kind === "link")
    return (
      <span className="grid shrink-0 place-items-center rounded-md bg-sky-50 text-sky-600" style={{ width: size, height: size }}>
        <Link2 className="h-4 w-4" />
      </span>
    );
  if (previewKind(file) === "image")
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/api/files/${file.id}`} alt="" loading="lazy" className="shrink-0 rounded-md bg-zinc-100 object-cover" style={{ width: size, height: size }} />
    );
  return (
    <span className="grid shrink-0 place-items-center rounded-md bg-brand-50 text-[10px] font-semibold uppercase text-brand-700" style={{ width: size, height: size }}>
      {ext(file.name)}
    </span>
  );
}

/** Open a vault item: preview a file the browser can show, otherwise download it; links open in a new tab. */
export function openVaultItem(f: VaultFile, preview: (f: VaultFile) => void) {
  if (f.kind === "link") window.open(f.url!, "_blank", "noopener,noreferrer");
  else if (previewKind(f)) preview(f);
  else window.open(`/api/files/${f.id}?download`, "_self");
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-zinc-950/40 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4 text-base font-semibold text-zinc-900">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Month folders first, newest month on top. Inside a month, posts by publish date. Everything else by name. */
function sortFolders(folders: VaultFolder[], posts: Map<string, FiledPost>) {
  const date = (f: VaultFolder) => (f.auto_task_id && posts.get(f.auto_task_id)?.publish_date) || "9999";
  return [...folders].sort(
    (a, b) => (b.auto_month ?? "").localeCompare(a.auto_month ?? "") || date(a).localeCompare(date(b)) || a.name.localeCompare(b.name),
  );
}

const shortDate = (d: string) => format(new Date(`${d}T00:00:00`), "d MMM");

type Prompt =
  | { kind: "folder" }
  | { kind: "link" }
  | { kind: "rename"; type: "file" | "folder"; id: string; name: string }
  | { kind: "move"; type: "file" | "folder"; id: string; name: string; current: string | null };

export function ClientVault({
  clientId,
  folders,
  files,
  posts = [],
  canEdit,
  canShare = false,
  names = {},
  meId,
  initialFolder,
}: {
  clientId: string;
  folders: VaultFolder[];
  files: VaultFile[];
  /** The Scheduled and Published posts that folders were filed from. */
  posts?: FiledPost[];
  canEdit: boolean;
  /** May share files and folders with the client. */
  canShare?: boolean;
  /** The client's people by id, for who added a file. */
  names?: Record<string, string>;
  meId: string;
  initialFolder: string | null;
}) {
  const router = useRouter();
  const [folderId, setFolderIdState] = useState<string | null>(
    initialFolder && folders.some((f) => f.id === initialFolder) ? initialFolder : null,
  );
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<VaultFile | null>(null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ name: string; p: number }[]>([]);
  const [drag, setDrag] = useState(false);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  // A folder that was deleted (here or by someone else) falls back to the top level.
  const current = folderId && folders.some((f) => f.id === folderId) ? folderId : null;

  function setFolderId(id: string | null) {
    setFolderIdState(id);
    setQuery("");
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("folder", id);
    else url.searchParams.delete("folder");
    window.history.replaceState(window.history.state, "", url);
  }

  const crumbs = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const out: VaultFolder[] = [];
    for (let at = current ? byId.get(current) : undefined, n = 0; at && n < 20; at = at.parent_id ? byId.get(at.parent_id) : undefined, n++) out.unshift(at);
    return out;
  }, [folders, current]);

  const postById = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const postOf = (f: VaultFolder | undefined) => (f?.auto_task_id ? postById.get(f.auto_task_id) : undefined);
  const currentPost = postOf(crumbs.at(-1));
  const wf = useWorkflow();

  const q = query.trim().toLowerCase();
  const shownFolders = sortFolders(
    q ? folders.filter((f) => f.name.toLowerCase().includes(q)) : folders.filter((f) => f.parent_id === current),
    postById,
  );
  const shownFiles = q
    ? files.filter((f) => f.name.toLowerCase().includes(q) || (f.url ?? "").toLowerCase().includes(q))
    : files.filter((f) => f.folder_id === current);
  const countIn = (id: string) => files.filter((f) => f.folder_id === id).length + folders.filter((f) => f.parent_id === id).length;

  function run(fn: () => Promise<{ error?: string } | { ok: true }>, after?: () => void) {
    setError(null);
    start(async () => {
      const r = await fn();
      if ("error" in r && r.error) setError(r.error);
      else after?.();
    });
  }

  async function upload(list: DroppedFile[]) {
    if (!canEdit || !list.length) return;
    setError(null);
    setProgress(list.map((d) => ({ name: d.dir ? `${d.dir}/${d.file.name}` : d.file.name, p: 0 })));
    const folderFor = folderMaker(folders, current, (parentId, name) => createVaultFolder({ clientId, parentId, name }) as Promise<{ id: string } | { error: string }>);
    for (const [i, { file, dir }] of list.entries()) {
      try {
        const target = await folderFor(dir);
        const res = await requestVaultUpload({ clientId, filename: file.name, size: file.size });
        if ("error" in res) throw new Error(res.error);
        await sendFile(res.url, file, (p) => setProgress((prev) => prev.map((x, j) => (j === i ? { ...x, p } : x))));
        const saved = await saveVaultFile({ clientId, folderId: target, name: file.name, key: res.key, mime: file.type, size: file.size });
        if ("error" in saved) throw new Error(saved.error);
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      }
    }
    setProgress([]);
    router.refresh();
  }

  const open = useMemo(() => openFolders(folders), [folders]);
  const share = (type: "file" | "folder", x: { id: string; name: string; shared?: boolean }) => {
    if (!x.shared && !confirm(`Share “${x.name}” with the client?${type === "folder" ? " They'll see everything in it, now and later." : ""}`)) return;
    run(() => shareVaultItem({ type, id: x.id, shared: !x.shared }));
  };
  const canChange = (createdBy: string | null) => canEdit || createdBy === meId;

  return (
    <section
      className={`card relative ${drag ? "ring-2 ring-brand-400" : ""}`}
      onDragOver={(e) => {
        if (!canEdit || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
      }}
      onDrop={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDrag(false);
        const hadFiles = e.dataTransfer.types.includes("Files");
        droppedFiles(e.dataTransfer).then((list) => {
          if (list.length) upload(list);
          else if (hadFiles) setError("That folder is empty.");
        });
      }}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-4 py-3 sm:px-5">
        <nav className="flex min-w-0 flex-1 items-center gap-0.5 text-sm" aria-label="Folder">
          <button type="button" onClick={() => setFolderId(null)} className={`rounded-md px-1.5 py-1 font-semibold transition hover:bg-zinc-100 ${current ? "text-zinc-500" : "text-zinc-900"}`}>
            All files
          </button>
          {crumbs.map((c, i) => (
            <span key={c.id} className="flex min-w-0 items-center gap-0.5">
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
              <button
                type="button"
                onClick={() => setFolderId(c.id)}
                className={`truncate rounded-md px-1.5 py-1 font-semibold transition hover:bg-zinc-100 ${i === crumbs.length - 1 ? "text-zinc-900" : "text-zinc-500"}`}
              >
                {c.name}
              </button>
            </span>
          ))}
          {current && open.has(current) && <span className="ml-1.5"><Visibility open /></span>}
        </nav>
        <label className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all files" className="input !py-1.5 !pl-8" aria-label="Search all files" />
        </label>
        {canEdit && (
          <div className="flex w-full gap-2 sm:w-auto">
            <button type="button" className="btn-secondary btn-sm flex-1 sm:flex-none" onClick={() => setPrompt({ kind: "folder" })}>
              <FolderPlus className="h-4 w-4" /> Folder
            </button>
            <button type="button" className="btn-secondary btn-sm flex-1 sm:flex-none" onClick={() => setPrompt({ kind: "link" })}>
              <Link2 className="h-4 w-4" /> Link
            </button>
            <button type="button" className="btn btn-sm flex-1 sm:flex-none" onClick={() => input.current?.click()} disabled={progress.length > 0}>
              <Upload className="h-4 w-4" /> Upload
            </button>
            <input
              ref={input}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const list = [...(e.target.files ?? [])];
                e.target.value = "";
                upload(list.map((file) => ({ file, dir: "" })));
              }}
            />
          </div>
        )}
      </div>

      {(progress.length > 0 || error) && (
        <div className="space-y-2 border-b border-zinc-100 px-5 py-3">
          {progress.map((p, i) => (
            <div key={i}>
              <div className="flex justify-between text-xs text-zinc-600">
                <span className="truncate">Uploading {p.name}</span>
                <span>{Math.round(p.p * 100)}%</span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded bg-zinc-100">
                <div className="h-full rounded bg-brand-600 transition-all" style={{ width: `${p.p * 100}%` }} />
              </div>
            </div>
          ))}
          {error && <p className="text-sm text-rose-600">{error}</p>}
        </div>
      )}

      {currentPost && !q && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-zinc-100 bg-zinc-50/60 px-4 py-2.5 text-xs text-zinc-600 sm:px-5">
          <StatusBadge status={currentPost.status} />
          {currentPost.publish_date && <span className="tabular-nums">{shortDate(currentPost.publish_date)}</span>}
          <span className="hidden sm:inline">Always the latest version of each deliverable</span>
          <Link href={`/tasks/${currentPost.id}`} className="ml-auto inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
            Open task <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {shownFolders.length === 0 && shownFiles.length === 0 ? (
        q ? (
          <EmptyState icon={Search} title="Nothing matches" compact>
            Try another word. Search looks through every folder.
          </EmptyState>
        ) : (
          <EmptyState icon={FolderOpen} title={current ? "This folder is empty" : "No files yet"} compact>
            {canEdit
              ? "Drop files here, or use Upload. Brand kits, logos, fonts and briefs saved here can be linked onto any task."
              : "Files the team saves for this client will show here."}
          </EmptyState>
        )
      ) : (
        <ul className="divide-y divide-zinc-100">
          {shownFolders.map((f) => (
            <li key={f.id} className="group flex items-center gap-3 px-4 py-2.5 transition hover:bg-zinc-50 sm:px-5">
              <button type="button" onClick={() => setFolderId(f.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-md ${f.auto_month ? "bg-teal-50 text-teal-600" : "bg-amber-50 text-amber-600"}`}>
                  {f.auto_month ? <CalendarCheck className="h-4 w-4" /> : <Folder className="h-4 w-4" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-zinc-900">{f.name}</span>
                  <span className="text-xs text-zinc-500">
                    {q && folderPath(folders, f.parent_id) ? `${folderPath(folders, f.parent_id)} · ` : ""}
                    {(f.from_client || f.client_uploads) && <ClientAdded />}
                    {postOf(f) && (
                      <span className="sm:hidden">
                        {wf.statusMeta(postOf(f)!.status).label}
                        {postOf(f)!.publish_date && ` ${shortDate(postOf(f)!.publish_date!)}`} ·{" "}
                      </span>
                    )}
                    {countIn(f.id)} {countIn(f.id) === 1 ? "item" : "items"}
                    {f.auto_month && " · Scheduled and published posts"}
                  </span>
                </span>
              </button>
              {postOf(f) && (
                <span className="hidden shrink-0 items-center gap-2.5 sm:flex">
                  {postOf(f)!.publish_date && <span className="text-xs text-zinc-500 tabular-nums">{shortDate(postOf(f)!.publish_date!)}</span>}
                  <StatusBadge status={postOf(f)!.status} />
                </span>
              )}
              {f.shared !== undefined && <Visibility open={open.has(f.id)} />}
              {countIn(f.id) > 0 && (
                <a href={`/api/files/zip?folder=${f.id}`} download className="icon-btn shrink-0" aria-label={`Download ${f.name} as a zip`} title="Download folder (.zip)">
                  <DownloadIcon />
                </a>
              )}
              {canChange(f.created_by) && (
                <RowActions
                  name={f.name}
                  pending={pending}
                  shared={!!f.shared}
                  // A folder that is open anyway (the client's own, or inside a shared one) has nothing to switch.
                  onShare={canShare && canEdit && f.shared !== undefined && (f.shared || !open.has(f.id)) ? () => share("folder", f) : undefined}
                  onRename={canEdit ? () => setPrompt({ kind: "rename", type: "folder", id: f.id, name: f.name }) : undefined}
                  onMove={canEdit ? () => setPrompt({ kind: "move", type: "folder", id: f.id, name: f.name, current: f.parent_id }) : undefined}
                  onDelete={() => {
                    const n = countIn(f.id);
                    if (!confirm(n ? `Delete “${f.name}” and everything in it? Files inside are also removed from any tasks they're linked to.${f.auto_month || f.auto_task_id ? " Deliverables stay on their tasks, but won't be filed here again." : ""}` : `Delete the folder “${f.name}”?`)) return;
                    run(() => deleteVaultFolder(f.id));
                  }}
                />
              )}
            </li>
          ))}
          {shownFiles.map((f) => (
            <li key={f.id} className="group flex items-center gap-3 px-4 py-2.5 transition hover:bg-zinc-50 sm:px-5">
              <button
                type="button"
                onClick={() => openVaultItem(f, setPreview)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                title={f.kind === "link" ? f.url! : previewKind(f) ? "Preview" : "Download"}
              >
                <VaultIcon file={f} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-zinc-900 group-hover:underline">{f.name}</span>
                  <span className="block truncate text-xs text-zinc-500">
                    {f.from_client && <ClientAdded />}
                    {[
                      q && folderPath(folders, f.folder_id),
                      f.kind === "link" ? f.url!.replace(/^https?:\/\/(www\.)?/, "") : fmtSize(f.size_bytes),
                      `${f.from_client && f.created_by && names[f.created_by] ? `${names[f.created_by]}, ` : ""}${format(new Date(f.created_at), "d MMM yyyy")}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </button>
              {f.shared !== undefined && <Visibility open={fileOpen(f, open)} />}
              {f.kind === "file" && (
                <a href={`/api/files/${f.id}?download`} className="icon-btn shrink-0" aria-label={`Download ${f.name}`} title="Download">
                  <DownloadIcon />
                </a>
              )}
              {canChange(f.created_by) && (
                <RowActions
                  name={f.name}
                  pending={pending}
                  shared={!!f.shared}
                  onShare={canShare && canEdit && f.shared !== undefined && (f.shared || !fileOpen(f, open)) ? () => share("file", f) : undefined}
                  onRename={canEdit ? () => setPrompt({ kind: "rename", type: "file", id: f.id, name: f.name }) : undefined}
                  onMove={canEdit ? () => setPrompt({ kind: "move", type: "file", id: f.id, name: f.name, current: f.folder_id }) : undefined}
                  onDelete={() => {
                    if (!confirm(`Delete “${f.name}”? It's also removed from any tasks it's linked to.${f.auto_asset_id ? " The deliverable stays on its own task, but won't be filed here again." : ""}`)) return;
                    run(() => deleteVaultFile(f.id));
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && drag && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-xl bg-brand-50/80 text-sm font-semibold text-brand-700">
          Drop to upload to {crumbs.at(-1)?.name ?? "All files"}
        </div>
      )}

      {prompt?.kind === "folder" && (
        <NamePrompt
          title={current ? `New folder in ${crumbs.at(-1)?.name}` : "New folder"}
          label="Folder name"
          pending={pending}
          onClose={() => setPrompt(null)}
          onSave={(name) => run(() => createVaultFolder({ clientId, parentId: current, name }), () => setPrompt(null))}
        />
      )}
      {prompt?.kind === "rename" && (
        <NamePrompt
          title="Rename"
          label="Name"
          initial={prompt.name}
          pending={pending}
          onClose={() => setPrompt(null)}
          onSave={(name) => run(() => renameVaultItem({ type: prompt.type, id: prompt.id, name }), () => setPrompt(null))}
        />
      )}
      {prompt?.kind === "link" && (
        <LinkPrompt
          pending={pending}
          onClose={() => setPrompt(null)}
          onSave={(url, name) => run(() => addVaultLink({ clientId, folderId: current, url, name }), () => setPrompt(null))}
        />
      )}
      {prompt?.kind === "move" && (
        <MovePrompt
          prompt={prompt}
          folders={folders}
          pending={pending}
          onClose={() => setPrompt(null)}
          onSave={(to) => run(() => moveVaultItem({ type: prompt.type, id: prompt.id, folderId: to }), () => setPrompt(null))}
        />
      )}
      {preview && <Preview file={preview} onClose={() => setPreview(null)} />}
    </section>
  );
}

/** Marks something the client added themselves. */
export function ClientAdded() {
  return (
    <span className="mr-1.5 rounded bg-emerald-50 px-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-700" title="Added by the client">
      Client
    </span>
  );
}

/** Whether the client can see a vault item. On phones only the ones they can see are marked, to keep names readable. */
function Visibility({ open }: { open: boolean }) {
  return open ? (
    <span className="chip shrink-0 bg-emerald-50 text-emerald-700" title="The client sees this on their Files page">
      <Eye className="h-3 w-3" /> <span className="hidden sm:inline">Client can see</span>
    </span>
  ) : (
    <span className="chip hidden shrink-0 bg-zinc-50 text-zinc-500 sm:inline-flex" title="The client can't see this">
      <Lock className="h-3 w-3" /> Team only
    </span>
  );
}

function RowActions({
  name,
  pending,
  shared,
  onShare,
  onRename,
  onMove,
  onDelete,
}: {
  name: string;
  pending: boolean;
  shared?: boolean;
  onShare?: () => void;
  onRename?: () => void;
  onMove?: () => void;
  onDelete: () => void;
}) {
  // Phones: one "more" button so names keep their room. Larger screens: the icons show on hover.
  const [open, setOpen] = useState(false);
  const hide = open ? "flex" : "hidden sm:flex";
  return (
    <div className="flex shrink-0 items-center">
      {!open && (
        <button type="button" className="icon-btn sm:hidden" onClick={() => setOpen(true)} aria-label={`More actions for ${name}`}>
          <MoreHorizontal className="h-4 w-4" />
        </button>
      )}
      <div className={`${hide} items-center sm:opacity-0 sm:transition sm:group-focus-within:opacity-100 sm:group-hover:opacity-100`}>
        {onShare && (
          <button type="button" className="icon-btn" onClick={onShare} disabled={pending} aria-label={shared ? `Stop sharing ${name} with the client` : `Share ${name} with the client`} title={shared ? "Stop sharing with client" : "Share with client"}>
            {shared ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
        {onRename && (
          <button type="button" className="icon-btn" onClick={onRename} disabled={pending} aria-label={`Rename ${name}`} title="Rename">
            <Pencil className="h-4 w-4" />
          </button>
        )}
        {onMove && (
          <button type="button" className="icon-btn" onClick={onMove} disabled={pending} aria-label={`Move ${name}`} title="Move to folder">
            <FolderInput className="h-4 w-4" />
          </button>
        )}
        <button type="button" className="icon-btn hover:!bg-rose-50 hover:!text-rose-600" onClick={onDelete} disabled={pending} aria-label={`Delete ${name}`} title="Delete">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function NamePrompt({
  title, label, initial = "", pending, onClose, onSave,
}: { title: string; label: string; initial?: string; pending: boolean; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial);
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name);
        }}
        className="space-y-4"
      >
        <label className="block">
          <span className="label">{label}</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className="input" maxLength={200} onFocus={(e) => e.target.select()} />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={pending || !name.trim()}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}

export function LinkPrompt({ pending, error, onClose, onSave }: { pending: boolean; error?: string | null; onClose: () => void; onSave: (url: string, name: string) => void }) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  return (
    <Dialog title="Add a link" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim()) onSave(url, name);
        }}
        className="space-y-3"
      >
        <label className="block">
          <span className="label">Link</span>
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/…" className="input" />
        </label>
        <label className="block">
          <span className="label">Name (optional)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Brand guidelines" className="input" />
        </label>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={pending || !url.trim()}>Add link</button>
        </div>
      </form>
    </Dialog>
  );
}

function MovePrompt({
  prompt, folders, pending, onClose, onSave,
}: {
  prompt: Extract<Prompt, { kind: "move" }>;
  folders: VaultFolder[];
  pending: boolean;
  onClose: () => void;
  onSave: (folderId: string | null) => void;
}) {
  // A folder can't move into itself or anything inside it.
  const blocked = new Set<string>();
  if (prompt.type === "folder") {
    blocked.add(prompt.id);
    for (let grew = true; grew; ) {
      grew = false;
      for (const f of folders) {
        if (f.parent_id && blocked.has(f.parent_id) && !blocked.has(f.id)) {
          blocked.add(f.id);
          grew = true;
        }
      }
    }
  }
  const options = folders
    .filter((f) => !blocked.has(f.id))
    .map((f) => ({ id: f.id, path: folderPath(folders, f.id) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const [to, setTo] = useState(prompt.current ?? "");
  const open = openFolders(folders);
  return (
    <Dialog title={`Move “${prompt.name}”`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(to || null);
        }}
        className="space-y-4"
      >
        <label className="block">
          <span className="label">Move to</span>
          <select autoFocus value={to} onChange={(e) => setTo(e.target.value)} className="input">
            <option value="">All files (top level)</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>{o.path}{open.has(o.id) ? " (client can see)" : ""}</option>
            ))}
          </select>
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={pending || (to || null) === prompt.current}>Move</button>
        </div>
      </form>
    </Dialog>
  );
}
