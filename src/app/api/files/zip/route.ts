import { NextResponse } from "next/server";
import { downloadZip } from "client-zip";
import { createClient } from "@/lib/supabase/server";
import { signDownload } from "@/lib/storage";

// Big folders of footage take a while to stream through.
export const maxDuration = 300;

type Stored = { name: string; storage_key: string | null; created_at?: string | null };
type Entry = { path: string; key: string; at?: string | null } | { path: string; folder: true };

// "Download all" as one .zip, so the browser never has to allow (or quietly drop) a burst of separate downloads.
// Files are fetched from storage one at a time and streamed straight into the zip, nothing is held in memory.
//   ?folder=<vault folder id>                     the folder and everything below it, sub-folders kept
//   ?task=<task id>&section=client|attachment     the task's files in that section, linked vault files and folders included
// Team only: RLS hides task files and the vault from everyone else, who get "Not found".
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const supabase = await createClient();
  const entries: Entry[] = [];
  let zipName = "Files";

  const folderId = params.get("folder");
  const taskId = params.get("task");
  if (folderId) {
    const { data: root } = await supabase.from("client_folders").select("id, client_id, name").eq("id", folderId).maybeSingle();
    if (!root) return new NextResponse("Not found", { status: 404 });
    zipName = root.name;
    await addFolder(supabase, root, "", entries);
  } else if (taskId) {
    const section = params.get("section");
    if (section !== "client" && section !== "attachment") return new NextResponse("Unknown section", { status: 400 });
    const [{ data: task }, { data: own }, { data: links }, { data: folderLinks }] = await Promise.all([
      supabase.from("tasks").select("title, client_id").eq("id", taskId).maybeSingle(),
      supabase.from("task_files").select("name, storage_key, created_at").eq("task_id", taskId).eq("kind", section).order("created_at"),
      supabase.from("task_vault_links").select("file:client_files(name, storage_key, kind, created_at)").eq("task_id", taskId).eq("section", section).order("created_at"),
      supabase.from("task_vault_folder_links").select("folder:client_folders(id, client_id, name)").eq("task_id", taskId).eq("section", section).order("created_at"),
    ]);
    if (!task) return new NextResponse("Not found", { status: 404 });
    zipName = `${task.title} - ${section === "client" ? "Client files" : "Attachments"}`;
    const names = new Names();
    for (const f of (own ?? []) as Stored[]) if (f.storage_key) entries.push({ path: names.take(f.name), key: f.storage_key, at: f.created_at });
    for (const l of (links ?? []) as unknown as { file: (Stored & { kind: string }) | null }[])
      if (l.file?.kind === "file" && l.file.storage_key) entries.push({ path: names.take(l.file.name), key: l.file.storage_key, at: l.file.created_at });
    for (const l of (folderLinks ?? []) as unknown as { folder: { id: string; client_id: string; name: string } | null }[])
      if (l.folder) await addFolder(supabase, l.folder, `${names.take(l.folder.name)}/`, entries);
  } else {
    return new NextResponse("Say what to download", { status: 400 });
  }

  const files = entries.filter((e) => "key" in e);
  if (!files.length) return new NextResponse("There are no files to download here.", { status: 404 });

  async function* items() {
    for (const e of entries) {
      if ("folder" in e) {
        yield { name: e.path };
        continue;
      }
      let res: Response | null = null;
      // One retry: a single dropped connection shouldn't cost the whole zip.
      for (let attempt = 0; attempt < 2 && !res?.ok; attempt++) {
        res = await fetch(await signDownload(e.key), { cache: "no-store" }).catch(() => null);
      }
      if (res?.ok && res.body) {
        yield { name: e.path, input: res.body, lastModified: e.at ? new Date(e.at) : undefined };
      } else {
        // Keep going, and leave a note in the zip so a missing file is noticed.
        yield { name: `${e.path} (could not download).txt`, input: `“${e.path}” could not be fetched from storage (${res?.status ?? "no connection"}). Download it on its own from the task or the vault.` };
      }
    }
  }

  const zip = downloadZip(items());
  const file = `${zipName}.zip`;
  return new NextResponse(zip.body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${file.replace(/[^\x20-\x7e]/g, "_").replace(/["\\/]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(file)}`,
      "Cache-Control": "private, no-store",
    },
  });
}

/** Adds a vault folder and everything below it under `prefix`, keeping the sub-folder layout. */
async function addFolder(
  supabase: Awaited<ReturnType<typeof createClient>>,
  root: { id: string; client_id: string; name: string },
  prefix: string,
  entries: Entry[],
) {
  const { data: all } = await supabase.from("client_folders").select("id, parent_id, name").eq("client_id", root.client_id);
  const folders = (all ?? []) as { id: string; parent_id: string | null; name: string }[];
  // Path of every folder below the root, relative to the zip.
  const paths = new Map<string, string>([[root.id, prefix]]);
  const namesIn = new Map<string, Names>([[root.id, new Names()]]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of folders)
      if (f.parent_id && paths.has(f.parent_id) && !paths.has(f.id)) {
        paths.set(f.id, `${paths.get(f.parent_id)}${namesIn.get(f.parent_id)!.take(f.name)}/`);
        namesIn.set(f.id, new Names());
        grew = true;
      }
  }
  const { data: files } = await supabase
    .from("client_files")
    .select("name, storage_key, folder_id, created_at")
    .in("folder_id", [...paths.keys()])
    .eq("kind", "file")
    .order("name");
  const byFolder = new Map<string, (Stored & { folder_id: string })[]>();
  for (const f of (files ?? []) as (Stored & { folder_id: string })[]) byFolder.set(f.folder_id, [...(byFolder.get(f.folder_id) ?? []), f]);
  for (const [id, path] of paths) {
    const here = byFolder.get(id) ?? [];
    // Empty sub-folders still show up, so the zip matches the vault.
    if (path && !here.length) entries.push({ path, folder: true });
    for (const f of here) if (f.storage_key) entries.push({ path: path + namesIn.get(id)!.take(f.name), key: f.storage_key, at: f.created_at });
  }
}

/** Zip entries need unique names: a second "logo.png" in the same place becomes "logo (2).png". */
class Names {
  private used = new Set<string>();
  take(raw: string) {
    const clean = raw.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim() || "file";
    let name = clean;
    for (let n = 2; this.used.has(name.toLowerCase()); n++) {
      const dot = clean.lastIndexOf(".");
      name = dot > 0 ? `${clean.slice(0, dot)} (${n})${clean.slice(dot)}` : `${clean} (${n})`;
    }
    this.used.add(name.toLowerCase());
    return name;
  }
}
