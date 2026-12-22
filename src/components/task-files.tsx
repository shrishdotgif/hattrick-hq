"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addLink, deleteFile, requestFileUpload, saveFile } from "@/app/actions/files";
import { unlinkVaultFile, unlinkVaultFolder } from "@/app/actions/vault";
import { ChevronRight, Folder, FolderOpen, Lock, Paperclip, Plus } from "lucide-react";
import type { LinkedVaultFile, LinkedVaultFolder, TaskFile, VaultFile, VaultFolder } from "@/lib/types";
import { droppedFiles } from "@/lib/dropped-files";
import { sendFile } from "@/lib/send-files";
import { ClientAdded, VaultIcon, openVaultItem } from "./client-vault";
import { VaultPicker } from "./vault-picker";

type Kind = "client" | "attachment";

const SECTIONS: { kind: Kind | "link"; title: string; hint: string }[] = [
  { kind: "client", title: "Client files", hint: "Footage, logos, brand kit" },
  { kind: "attachment", title: "Attachments", hint: "Scripts, decks, subtitles" },
  { kind: "link", title: "Links", hint: "Drive folders, references" },
];

/** Anything served by /api/files/[id]: task files and client vault files. */
export type PreviewFile = Pick<TaskFile, "id" | "name" | "mime" | "size_bytes">;

const TEXT_EXT = /\.(txt|srt|vtt|csv|md|json|xml|html?|css|js|ts|log|ass|ssa|sbv|rtf)$/i;

/** How a file can be shown on the page. */
export function previewKind(f: PreviewFile): "image" | "video" | "audio" | "pdf" | "text" | null {
  const m = f.mime ?? "";
  if (m.startsWith("image/") && !/photoshop|tiff/.test(m)) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m === "application/pdf" || /\.pdf$/i.test(f.name)) return "pdf";
  if (m.startsWith("text/") || m === "application/json" || TEXT_EXT.test(f.name)) return "text";
  return null;
}

export function fmtSize(n: number | null) {
  if (!n) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function ext(name: string) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name);
  return m ? m[1].toUpperCase() : "FILE";
}

export function TaskFiles({
  taskId,
  files,
  vaultFiles = [],
  vaultFolders = [],
  clientId = null,
  canUpload,
  canEditLinks,
  meId,
  names = {},
}: {
  taskId: string;
  files: TaskFile[];
  /** Files from the client's vault linked onto this task. */
  vaultFiles?: LinkedVaultFile[];
  /** Whole vault folders linked onto this task, with what is inside them now. */
  vaultFolders?: LinkedVaultFolder[];
  /** The task's client, which has the vault to pick from (none for internal tasks). */
  clientId?: string | null;
  canUpload: boolean;
  canEditLinks: boolean;
  meId: string;
  /** People by id, for who on the client's side added a file. */
  names?: Record<string, string>;
}) {
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [picking, setPicking] = useState<Kind | "link" | null>(null);
  const list = (k: Kind | "link") => files.filter((f) => f.kind === k);
  const fromVault = (k: Kind | "link") => vaultFiles.filter((f) => f.section === k);
  const foldersIn = (k: Kind | "link") => vaultFolders.filter((f) => f.section === k);
  // A linked folder counts once, however much is inside it.
  const inSection = (k: Kind | "link") => list(k).length + fromVault(k).length + foldersIn(k).length;
  const total = files.length + vaultFiles.length + vaultFolders.length;
  // Files in a section, counting each linked folder's files, for "Download all".
  const downloadableIn = (k: Kind) =>
    list(k).filter((f) => f.storage_key).length +
    fromVault(k).filter((f) => f.kind === "file").length +
    foldersIn(k).reduce((n, f) => n + f.files.filter((x) => x.kind === "file").length, 0);
  // "From client vault" sits next to every add button when the task has a client.
  const vaultButton = (k: Kind | "link") =>
    clientId ? (
      <button type="button" onClick={() => setPicking(k)} className="inline-flex items-center justify-center gap-1 whitespace-nowrap font-medium text-zinc-600 hover:text-zinc-900" title="Pick from files saved in the client's vault">
        <FolderOpen className="h-3.5 w-3.5" /> From vault
      </button>
    ) : null;
  return (
    <section className="card overflow-hidden">
      <div className="card-header">
        <h2 className="card-title">
          <Paperclip /> Files &amp; links
          {total > 0 && <span className="count bg-zinc-100 text-zinc-600">{total}</span>}
        </h2>
        <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
          <Lock className="h-3 w-3" /> {files.some((f) => f.from_client) ? "Client sees only what they added" : "Team only"}
        </span>
      </div>
      {/* Three equal columns on wide screens, stacked on phones. Each section is self-contained so more sources can slot in. */}
      <div className="grid grid-cols-1 divide-y divide-zinc-100 md:grid-cols-3 md:divide-x md:divide-y-0">
        {SECTIONS.map((s) => (
          <div key={s.kind} className="flex min-w-0 flex-col p-5">
            <div className="mb-3 flex min-h-9 items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
                  {s.title}
                  {inSection(s.kind) > 0 && <span className="text-xs font-normal text-zinc-400 tabular-nums">{inSection(s.kind)}</span>}
                </h3>
                <p className="truncate text-xs text-zinc-500" title={s.hint}>{s.hint}</p>
              </div>
              {s.kind !== "link" && downloadableIn(s.kind) > 1 && <DownloadAll href={`/api/files/zip?task=${taskId}&section=${s.kind}`} />}
            </div>
            <VaultFolderRows taskId={taskId} clientId={clientId} folders={foldersIn(s.kind)} canEdit={s.kind === "link" ? canEditLinks : canUpload} onPreview={setPreview} />
            <VaultRows taskId={taskId} files={fromVault(s.kind)} canEdit={s.kind === "link" ? canEditLinks : canUpload} onPreview={setPreview} />
            {s.kind === "link" ? (
              <Links taskId={taskId} links={list("link")} names={names} canEdit={canEditLinks} meId={meId} hasVault={fromVault("link").length + foldersIn("link").length > 0} vaultButton={vaultButton("link")} />
            ) : (
              <FileList
                taskId={taskId}
                kind={s.kind}
                files={list(s.kind)}
                names={names}
                canUpload={canUpload}
                meId={meId}
                onPreview={setPreview}
                hasVault={fromVault(s.kind).length + foldersIn(s.kind).length > 0}
                vaultButton={vaultButton(s.kind)}
              />
            )}
          </div>
        ))}
      </div>
      {preview && <Preview file={preview} onClose={() => setPreview(null)} />}
      {picking && clientId && (
        <VaultPicker
          taskId={taskId}
          clientId={clientId}
          section={picking}
          linked={new Set(vaultFiles.map((f) => f.id))}
          linkedFolders={new Set(vaultFolders.map((f) => f.id))}
          onClose={() => setPicking(null)}
        />
      )}
    </section>
  );
}

/**
 * One .zip of everything, built on the server. Separate downloads fired one after another get
 * blocked by Chrome ("download multiple files?") and Safari, so only the first file arrived.
 */
export function DownloadAll({ href, label = "Download all" }: { href: string; label?: string }) {
  return (
    <a href={href} download className="text-xs font-medium text-zinc-500 hover:text-zinc-900" title="Download everything as one .zip">
      {label}
    </a>
  );
}

function FileList({
  taskId,
  kind,
  files,
  names,
  canUpload,
  meId,
  onPreview,
  hasVault,
  vaultButton,
}: {
  taskId: string;
  kind: Kind;
  files: TaskFile[];
  names: Record<string, string>;
  canUpload: boolean;
  meId: string;
  onPreview: (f: TaskFile) => void;
  hasVault: boolean;
  vaultButton: React.ReactNode;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ name: string; p: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [pending, start] = useTransition();

  async function upload(list: File[]) {
    setError(null);
    setProgress(list.map((f) => ({ name: f.name, p: 0 })));
    for (const [i, file] of list.entries()) {
      try {
        const res = await requestFileUpload({ taskId, filename: file.name, size: file.size });
        if ("error" in res) throw new Error(res.error);
        await sendFile(res.url, file, (p) => setProgress((prev) => prev.map((x, j) => (j === i ? { ...x, p } : x))));
        const done = await saveFile({ taskId, kind, name: file.name, key: res.key, mime: file.type, size: file.size });
        if ("error" in done) throw new Error(done.error);
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      }
    }
    setProgress([]);
    router.refresh();
  }

  return (
    <div className="space-y-1.5">
      {files.length === 0 && !hasVault && !canUpload && <p className="text-sm text-zinc-400">Nothing yet.</p>}
      {files.map((f) => {
        const can = previewKind(f);
        return (
          <div key={f.id} className="group flex items-center gap-2 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-2 text-sm shadow-xs transition hover:border-zinc-300">
            <span className="grid h-7 w-9 shrink-0 place-items-center rounded-md bg-brand-50 text-[10px] font-semibold uppercase text-brand-700">{ext(f.name)}</span>
            <button
              type="button"
              onClick={() => (can ? onPreview(f) : window.open(`/api/files/${f.id}?download`, "_self"))}
              className="min-w-0 flex-1 text-left"
              title={can ? "Preview" : "Download"}
            >
              <span className="line-clamp-2 font-medium text-zinc-900 [overflow-wrap:anywhere] hover:underline">{f.name}</span>
              <span className="block text-xs text-zinc-500">
                {f.from_client && <ClientAdded />}{" "}
                <span className="whitespace-nowrap">{fmtSize(f.size_bytes)}</span>
                {f.from_client && names[f.created_by ?? ""] && <span className="block truncate">{names[f.created_by ?? ""]}</span>}
              </span>
            </button>
            <a href={`/api/files/${f.id}?download`} className="shrink-0 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900" aria-label={`Download ${f.name}`} title="Download">
              <DownloadIcon />
            </a>
            {(canUpload || f.created_by === meId) && (
              <button
                type="button"
                disabled={pending}
                className="hidden shrink-0 rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 group-hover:block"
                aria-label={`Delete ${f.name}`}
                title="Delete"
                onClick={() => {
                  if (!confirm(`Delete ${f.name}?`)) return;
                  start(async () => {
                    const r = await deleteFile(f.id);
                    if ("error" in r && r.error) setError(r.error);
                  });
                }}
              >
                ×
              </button>
            )}
          </div>
        );
      })}
      {canUpload && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDrag(false);
            const hadFiles = e.dataTransfer.types.includes("Files");
            // A dropped folder uploads every file inside it.
            const list = (await droppedFiles(e.dataTransfer)).map((d) => d.file);
            if (list.length) upload(list);
            else if (hadFiles) setError("That folder is empty.");
          }}
          className={`rounded-lg border border-dashed p-2 text-center text-sm ${drag ? "border-brand-400 bg-brand-50" : "border-zinc-300 bg-zinc-50/50 hover:border-zinc-400"}`}
        >
          <input
            ref={input}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              e.target.value = "";
              if (list.length) upload(list);
            }}
          />
          {progress.length ? (
            <div className="space-y-1.5 text-left">
              {progress.map((p, i) => (
                <div key={i}>
                  <div className="flex justify-between text-xs">
                    <span className="truncate">{p.name}</span>
                    <span>{Math.round(p.p * 100)}%</span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded bg-zinc-100">
                    <div className="h-full rounded bg-brand-600 transition-all" style={{ width: `${p.p * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <AddChoices
              primary={
                <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center justify-center gap-1 whitespace-nowrap font-medium text-zinc-600 hover:text-zinc-900" title="Upload from this computer, or drop files here">
                  <Plus className="h-3.5 w-3.5" /> {vaultButton ? "Upload" : "Add files"}
                  {!vaultButton && <span className="font-normal text-zinc-400">or drop here</span>}
                </button>
              }
              secondary={vaultButton}
            />
          )}
          {!progress.length && vaultButton && <p className="mt-1.5 text-xs text-zinc-400">or drop files here</p>}
        </div>
      )}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

function Links({
  taskId, links, names, canEdit, meId, hasVault, vaultButton,
}: { taskId: string; links: TaskFile[]; names: Record<string, string>; canEdit: boolean; meId: string; hasVault: boolean; vaultButton: React.ReactNode }) {
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-1.5">
      {links.length === 0 && !hasVault && !canEdit && <p className="text-sm text-zinc-400">Nothing yet.</p>}
      {links.map((l) => (
        <div key={l.id} className="group flex items-center gap-2 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-2 text-sm shadow-xs transition hover:border-zinc-300">
          <LinkIcon />
          <a href={l.url!} target="_blank" rel="noreferrer" className="min-w-0 flex-1" title={l.url!}>
            <LinkLabel name={l.name} url={l.url!} by={l.from_client ? (names[l.created_by ?? ""] ?? "") : undefined} />
          </a>
          {(canEdit || l.created_by === meId) && (
            <button
              type="button"
              disabled={pending}
              className="hidden shrink-0 rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 group-hover:block"
              aria-label={`Remove ${l.name}`}
              onClick={() =>
                start(async () => {
                  const r = await deleteFile(l.id);
                  if ("error" in r && r.error) setError(r.error);
                })
              }
            >
              ×
            </button>
          )}
        </div>
      ))}
      {canEdit &&
        (adding ? (
          <form
            className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50/60 p-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await addLink({ taskId, url, name });
                if ("error" in r && r.error) setError(r.error);
                else {
                  setUrl("");
                  setName("");
                  setAdding(false);
                  setError(null);
                }
              });
            }}
          >
            <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a link" className="input !py-1.5" />
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" className="input !py-1.5" />
            <div className="flex gap-2">
              <button className="btn btn-sm" disabled={pending || !url.trim()}>
                Add
              </button>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setAdding(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="rounded-lg border border-dashed border-zinc-300 bg-zinc-50/50 p-2 text-center text-sm transition hover:border-zinc-400">
            <AddChoices
              primary={
                <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center justify-center gap-1 whitespace-nowrap font-medium text-zinc-600 hover:text-zinc-900">
                  <Plus className="h-3.5 w-3.5" /> {vaultButton ? "Paste link" : "Add link"}
                </button>
              }
              secondary={vaultButton}
            />
          </div>
        ))}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

/** One add button, or two side by side ("Upload" and "From vault") that stack when the column is narrow. */
function AddChoices({ primary, secondary }: { primary: React.ReactNode; secondary: React.ReactNode }) {
  if (!secondary) return <div className="truncate py-0.5">{primary}</div>;
  // Two separate buttons, side by side when there's room and stacked when the column is narrow.
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2 text-sm [&>*]:rounded-md [&>*]:border [&>*]:border-zinc-200 [&>*]:bg-white [&>*]:px-2.5 [&>*]:py-1.5 [&>*]:shadow-xs [&>*]:transition [&>*:hover]:border-zinc-300 [&>*:hover]:bg-zinc-50">
      {primary}
      {secondary}
    </div>
  );
}

/** "docs.google.com/document/…": the site plus the start of the path, short enough for one line. */
export function prettyUrl(url: string) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const first = u.pathname.split("/").filter(Boolean)[0];
    if (!first) return host;
    const more = u.pathname.split("/").filter(Boolean).length > 1 || u.search;
    return `${host}/${first.length > 24 ? `${first.slice(0, 24)}…` : first}${more ? "/…" : ""}`;
  } catch {
    return url.replace(/^https?:\/\/(www\.)?/, "");
  }
}

/** A link's name on one line and its site underneath. A link saved without a name shows the short address instead of the raw URL. */
function LinkLabel({ name, url, by }: { name: string; url: string; /** Set when the client added it. */ by?: string }) {
  const bare = url.replace(/^https?:\/\/(www\.)?/, "");
  const unnamed = !name || name === url || bare.startsWith(name.replace(/…$/, ""));
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  return (
    <>
      <span className="block truncate font-medium text-zinc-900 hover:underline">{unnamed ? host || prettyUrl(url) : name}</span>
      <span className="block truncate text-xs text-zinc-500">
        {by !== undefined && <ClientAdded />}
        {unnamed ? prettyUrl(url).slice(host.length) || "/" : host}
      </span>
      {by && <span className="block truncate text-xs text-zinc-500">{by}</span>}
    </>
  );
}

/** Vault files linked into one section: same look as uploads, marked "Vault", and removing only unlinks them. */
function VaultRows({ taskId, files, canEdit, onPreview }: { taskId: string; files: LinkedVaultFile[]; canEdit: boolean; onPreview: (f: PreviewFile) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!files.length) return null;
  return (
    <div className="mb-1.5 space-y-1.5">
      {files.map((f) => (
        <div key={f.id} className="group flex items-center gap-2 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-2 text-sm shadow-xs transition hover:border-zinc-300">
          <VaultIcon file={f} size={28} />
          <button type="button" onClick={() => openVaultItem(f, onPreview)} className="min-w-0 flex-1 text-left" title={f.kind === "link" ? f.url! : "Open"}>
            <span className="line-clamp-2 font-medium text-zinc-900 [overflow-wrap:anywhere] hover:underline">{f.name}</span>
            <span className="block truncate text-xs text-zinc-500">
              <span className="mr-1.5 rounded bg-amber-50 px-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700" title="Saved in the client's vault">Vault</span>
              {f.kind === "link" ? prettyUrl(f.url!) : fmtSize(f.size_bytes)}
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
              className="hidden shrink-0 rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 group-hover:block"
              aria-label={`Remove ${f.name} from this task`}
              title="Remove from this task (stays in the vault)"
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await unlinkVaultFile({ taskId, fileId: f.id });
                  if ("error" in r && r.error) setError(r.error);
                })
              }
            >
              ×
            </button>
          )}
        </div>
      ))}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

/**
 * Whole vault folders linked onto a section. Live: they show what is in the folder now, so files
 * added to it later appear here too. Collapsed to one row; open it to browse, sub-folders included.
 * Removing only unlinks the folder from the task (it stays in the vault).
 */
function VaultFolderRows({
  taskId, clientId, folders, canEdit, onPreview,
}: { taskId: string; clientId: string | null; folders: LinkedVaultFolder[]; canEdit: boolean; onPreview: (f: PreviewFile) => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!folders.length) return null;
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div className="mb-1.5 space-y-1.5">
      {folders.map((f) => {
        const isOpen = open.has(f.id);
        const fileCount = f.files.filter((x) => x.kind === "file").length;
        const linkCount = f.files.length - fileCount;
        const summary = [
          fileCount && `${fileCount} file${fileCount === 1 ? "" : "s"}`,
          linkCount && `${linkCount} link${linkCount === 1 ? "" : "s"}`,
        ].filter(Boolean).join(", ") || "Empty";
        const downloadable = f.files.filter((x) => x.kind === "file");
        return (
          <div key={f.id} className="group/folder overflow-hidden rounded-lg border border-zinc-200/80 bg-white text-sm shadow-xs transition hover:border-zinc-300">
            <div className="flex items-center gap-2 px-2.5 py-2">
              <button
                type="button"
                onClick={() => toggle(f.id)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                aria-expanded={isOpen}
                title={isOpen ? "Hide what's inside" : "Show what's inside"}
              >
                <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-amber-50 text-amber-600">
                  {isOpen ? <FolderOpen className="h-4 w-4" /> : <Folder className="h-4 w-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 font-medium text-zinc-900 [overflow-wrap:anywhere]">{f.name}</span>
                  <span className="block truncate text-xs text-zinc-500">
                    <span className="mr-1.5 rounded bg-amber-50 px-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700" title="A live folder from the client's vault: new files added to it show up here">
                      Vault
                    </span>
                    {summary}
                  </span>
                </span>
              </button>
              {canEdit && (
                <button
                  type="button"
                  disabled={pending}
                  className="hidden shrink-0 rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 group-hover/folder:block"
                  aria-label={`Remove the ${f.name} folder from this task`}
                  title="Remove from this task (stays in the vault)"
                  onClick={() =>
                    start(async () => {
                      setError(null);
                      const r = await unlinkVaultFolder({ taskId, folderId: f.id });
                      if ("error" in r && r.error) setError(r.error);
                    })
                  }
                >
                  ×
                </button>
              )}
            </div>
            {isOpen && (
              <div className="border-t border-zinc-100 bg-zinc-50/60 px-1.5 py-1.5">
                <FolderTree parentId={f.id} folders={f.subfolders} files={f.files} onPreview={onPreview} />
                <div className="mt-1 flex items-center justify-between gap-2 px-1.5 pt-1 text-xs">
                  {clientId ? (
                    <a href={`/clients/${clientId}?view=files&folder=${f.id}`} className="font-medium text-zinc-500 hover:text-zinc-900">
                      Open in vault
                    </a>
                  ) : <span />}
                  {downloadable.length > 0 && <DownloadAll href={`/api/files/zip?folder=${f.id}`} />}
                </div>
              </div>
            )}
          </div>
        );
      })}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

/** What is inside a linked folder: sub-folders first (each opens in place), then files and links. */
function FolderTree({
  parentId, folders, files, onPreview, depth = 0,
}: { parentId: string; folders: VaultFolder[]; files: VaultFile[]; onPreview: (f: PreviewFile) => void; depth?: number }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const subs = folders.filter((x) => x.parent_id === parentId);
  const here = files.filter((x) => x.folder_id === parentId);
  if (!subs.length && !here.length)
    return <p className="px-2 py-1.5 text-xs text-zinc-400">{depth ? "Empty folder" : "This folder is empty. Files added to it in the vault show up here."}</p>;
  return (
    <ul className={depth ? "ml-3 border-l border-zinc-200 pl-1.5" : ""}>
      {subs.map((s) => {
        const isOpen = open.has(s.id);
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() =>
                setOpen((o) => {
                  const n = new Set(o);
                  if (n.has(s.id)) n.delete(s.id);
                  else n.add(s.id);
                  return n;
                })
              }
              className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left hover:bg-white"
              aria-expanded={isOpen}
            >
              <ChevronRight className={`h-3 w-3 shrink-0 text-zinc-400 transition-transform ${isOpen ? "rotate-90" : ""}`} />
              <Folder className="h-4 w-4 shrink-0 text-amber-500" />
              <span className="truncate font-medium text-zinc-800">{s.name}</span>
            </button>
            {isOpen && <FolderTree parentId={s.id} folders={folders} files={files} onPreview={onPreview} depth={depth + 1} />}
          </li>
        );
      })}
      {here.map((x) => (
        <li key={x.id} className="group/item flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-white">
          <span className="w-3 shrink-0" />
          <VaultIcon file={x} size={22} />
          {/* Narrow columns: the name gets the room; size or site is in the tooltip, download shows on hover. */}
          <button
            type="button"
            onClick={() => openVaultItem(x, onPreview)}
            className="min-w-0 flex-1 text-left"
            title={`${x.name} · ${x.kind === "link" ? x.url : fmtSize(x.size_bytes)}`}
          >
            <span className="block truncate text-zinc-800 hover:underline">{x.name}</span>
          </button>
          {x.kind === "file" && (
            <a href={`/api/files/${x.id}?download`} className="shrink-0 rounded p-0.5 text-zinc-400 opacity-0 hover:bg-zinc-100 hover:text-zinc-900 focus:opacity-100 group-hover/item:opacity-100 [@media(hover:none)]:opacity-100" aria-label={`Download ${x.name}`} title="Download">
              <DownloadIcon />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Preview({ file, onClose }: { file: PreviewFile; onClose: () => void }) {
  const kind = previewKind(file);
  const src = `/api/files/${file.id}`;
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    // Capture Esc first so it closes the preview, not the task pop-up behind it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  useEffect(() => {
    if (kind !== "text") return;
    let live = true;
    fetch(`${src}?text`)
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((t) => live && setText(t))
      .catch(() => live && setText("Could not load this file. Download it instead."));
    return () => {
      live = false;
    };
  }, [kind, src]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/80 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" onClick={onClose} role="dialog" aria-modal="true" aria-label={file.name}>
      <div className="flex items-center gap-3 px-4 py-3 text-sm text-white" onClick={(e) => e.stopPropagation()}>
        <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
        <span className="text-white/60">{fmtSize(file.size_bytes)}</span>
        <a href={`${src}?download`} className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20">
          Download
        </a>
        <button type="button" onClick={onClose} className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20" aria-label="Close preview">
          Close
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-4 pt-0" onClick={(e) => e.stopPropagation()}>
        {kind === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={file.name} className="max-h-full max-w-full rounded object-contain" />
        )}
        {kind === "video" && <video src={src} controls autoPlay className="max-h-full max-w-full rounded bg-black" />}
        {kind === "audio" && <audio src={src} controls autoPlay className="w-full max-w-xl" />}
        {kind === "pdf" && <iframe src={src} title={file.name} className="h-full w-full max-w-5xl rounded bg-white" />}
        {kind === "text" && (
          <pre className="h-full w-full max-w-4xl overflow-auto whitespace-pre-wrap rounded bg-white p-5 text-[13px] leading-relaxed text-zinc-800">
            {text ?? "Loading…"}
          </pre>
        )}
      </div>
    </div>
  );
}

export function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
    </svg>
  );
}

export function LinkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400" aria-hidden="true">
      <path d="M10 13a5 5 0 007.07 0l3-3a5 5 0 00-7.07-7.07l-1 1M14 11a5 5 0 00-7.07 0l-3 3a5 5 0 007.07 7.07l1-1" />
    </svg>
  );
}
