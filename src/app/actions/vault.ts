"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getMe } from "@/lib/auth";
import { deleteObject, signUpload, storageConfigured } from "@/lib/storage";
import { decryptSecret, encryptSecret, vaultKeyConfigured } from "@/lib/vault-crypto";
import { cleanUrl, linkName } from "@/lib/web-link";
import type { VaultFile, VaultFolder } from "@/lib/types";

const MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
const NEEDS_MIGRATION =
  "The client vault needs a one-time database update: run supabase/migrations/0011_client_vault.sql in the Supabase SQL Editor.";
const NO_KEY =
  "Logins need an encryption key first: add VAULT_ENCRYPTION_KEY in Vercel (Settings → Environment Variables) and redeploy.";
const friendly = (e: { code?: string; message: string }) =>
  e.code === "42P01" || e.code === "PGRST205" || e.code === "42703" ? NEEDS_MIGRATION : e.message;

async function team() {
  const me = await getMe();
  return me.kind === "team" ? me : null;
}

const done = () => {
  revalidatePath("/", "layout");
  return { ok: true as const };
};

// ---------------------------------------------------------------------------
// Files, links and folders
// ---------------------------------------------------------------------------

/** Everything in a client's vault (for the task page's "Link from vault" picker). */
export async function listVault(clientId: string) {
  if (!(await team())) return { error: "Only the team can open the vault" };
  const supabase = await createClient();
  const [folders, files] = await Promise.all([
    supabase.from("client_folders").select("*").eq("client_id", clientId).order("name"),
    supabase.from("client_files").select("*").eq("client_id", clientId).order("name"),
  ]);
  const err = folders.error ?? files.error;
  if (err) return { error: friendly(err) };
  return { folders: (folders.data ?? []) as VaultFolder[], files: (files.data ?? []) as VaultFile[] };
}

export async function requestVaultUpload(input: { clientId: string; filename: string; size: number }) {
  const me = await team();
  if (!me) return { error: "Only the team can upload" };
  if (!me.role?.upload_files) return { error: "Your role can't upload files" };
  if (!storageConfigured()) return { error: "File storage is not configured yet (see README: Cloudflare R2)" };
  if (input.size > MAX_BYTES) return { error: "File is larger than 5 GB" };
  const supabase = await createClient();
  const { data: client } = await supabase.from("clients").select("id").eq("id", input.clientId).maybeSingle();
  if (!client) return { error: "Client not found" };
  const safe = input.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const key = `clients/${input.clientId}/vault/${crypto.randomUUID()}-${safe}`;
  return { url: await signUpload(key), key };
}

export async function saveVaultFile(input: {
  clientId: string;
  folderId: string | null;
  name: string;
  key: string;
  mime: string;
  size: number;
}) {
  const me = await team();
  if (!me) return { error: "Only the team can upload" };
  if (!input.key.startsWith(`clients/${input.clientId}/vault/`)) return { error: "Invalid upload" };
  const supabase = await createClient();
  const { error } = await supabase.from("client_files").insert({
    client_id: input.clientId,
    folder_id: input.folderId,
    kind: "file",
    name: input.name.trim().slice(0, 200) || "Untitled",
    storage_key: input.key,
    mime: input.mime || null,
    size_bytes: input.size,
    created_by: me.id,
  });
  if (error) {
    await deleteObject(input.key).catch(() => {});
    return { error: friendly(error) };
  }
  return done();
}

export async function addVaultLink(input: { clientId: string; folderId: string | null; url: string; name?: string }) {
  const me = await team();
  if (!me) return { error: "Only the team can add links" };
  const u = cleanUrl(input.url);
  if ("error" in u) return u;
  const name = linkName(input.name, u.url);
  const supabase = await createClient();
  const { error } = await supabase
    .from("client_files")
    .insert({ client_id: input.clientId, folder_id: input.folderId, kind: "link", name, url: u.url, created_by: me.id });
  if (error) return { error: friendly(error) };
  return done();
}

export async function createVaultFolder(input: { clientId: string; parentId: string | null; name: string }) {
  const me = await team();
  if (!me) return { error: "Only the team can add folders" };
  const name = input.name.trim().slice(0, 120);
  if (!name) return { error: "Enter a folder name" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("client_folders")
    .insert({ client_id: input.clientId, parent_id: input.parentId, name, created_by: me.id })
    .select("id")
    .single();
  if (error) return { error: friendly(error) };
  return { ...done(), id: data.id as string };
}

export async function renameVaultItem(input: { type: "file" | "folder"; id: string; name: string }) {
  const name = input.name.trim().slice(0, input.type === "file" ? 200 : 120);
  if (!name) return { error: "Name can't be empty" };
  const supabase = await createClient();
  const table = input.type === "file" ? "client_files" : "client_folders";
  const { error, count } = await supabase.from(table).update({ name }, { count: "exact" }).eq("id", input.id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: "Your role can't change this" };
  return done();
}

/** Move a file or folder into another folder of the same client (null = top level). */
export async function moveVaultItem(input: { type: "file" | "folder"; id: string; folderId: string | null }) {
  const supabase = await createClient();
  if (input.type === "folder") {
    if (input.folderId === input.id) return { error: "A folder can't go inside itself" };
    // Don't let a folder move into one of its own sub-folders.
    const { data: all } = await supabase.from("client_folders").select("id,parent_id");
    const parent = new Map((all ?? []).map((f) => [f.id as string, f.parent_id as string | null]));
    for (let at = input.folderId; at; at = parent.get(at) ?? null) {
      if (at === input.id) return { error: "A folder can't go inside itself" };
    }
  }
  const table = input.type === "file" ? "client_files" : "client_folders";
  const column = input.type === "file" ? "folder_id" : "parent_id";
  const { error, count } = await supabase.from(table).update({ [column]: input.folderId }, { count: "exact" }).eq("id", input.id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: "Your role can't move this" };
  return done();
}

/** Lets the client see a file or a whole folder on their portal's Files page, or stops it. */
export async function shareVaultItem(input: { type: "file" | "folder"; id: string; shared: boolean }) {
  const me = await team();
  if (!me?.role?.send_to_client) return { error: "Your role can't share with clients" };
  const supabase = await createClient();
  const table = input.type === "file" ? "client_files" : "client_folders";
  const { error, count } = await supabase.from(table).update({ shared: input.shared }, { count: "exact" }).eq("id", input.id);
  if (error)
    return {
      error: ["PGRST204", "42703"].includes(error.code)
        ? "Sharing needs a one-time database update: run supabase/migrations/0021_client_uploads.sql in the Supabase SQL Editor."
        : friendly(error),
    };
  if (!count) return { error: "Your role can't change this" };
  return done();
}

export async function deleteVaultFile(id: string) {
  const supabase = await createClient();
  const { data: f } = await supabase.from("client_files").select("storage_key").eq("id", id).maybeSingle();
  const { error, count } = await supabase.from("client_files").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: "Your role can't delete this" };
  if (f?.storage_key) await deleteObject(f.storage_key).catch(() => {});
  return done();
}

/** Deletes a folder with everything inside it (sub-folders and files). */
export async function deleteVaultFolder(id: string) {
  const supabase = await createClient();
  const { data: folder } = await supabase.from("client_folders").select("client_id").eq("id", id).maybeSingle();
  if (!folder) return { error: "Folder not found" };
  const [{ data: folders }, { data: files }] = await Promise.all([
    supabase.from("client_folders").select("id,parent_id").eq("client_id", folder.client_id),
    supabase.from("client_files").select("folder_id,storage_key").eq("client_id", folder.client_id),
  ]);
  const inside = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of folders ?? []) {
      if (f.parent_id && inside.has(f.parent_id) && !inside.has(f.id)) {
        inside.add(f.id);
        grew = true;
      }
    }
  }
  const keys = (files ?? []).filter((f) => f.folder_id && inside.has(f.folder_id) && f.storage_key).map((f) => f.storage_key as string);
  const { error, count } = await supabase.from("client_folders").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: "Your role can't delete this folder" };
  await Promise.all(keys.map((k) => deleteObject(k).catch(() => {})));
  return done();
}

// ---------------------------------------------------------------------------
// Linking vault files onto tasks
// ---------------------------------------------------------------------------

export async function linkVaultFiles(input: { taskId: string; fileIds: string[]; folderIds?: string[]; section: "client" | "attachment" | "link" }) {
  const me = await team();
  if (!me) return { error: "Only the team can link files" };
  const folderIds = input.folderIds ?? [];
  if (!input.fileIds.length && !folderIds.length) return { error: "Pick at least one file or folder" };
  const supabase = await createClient();
  if (input.fileIds.length) {
    const { error } = await supabase.from("task_vault_links").upsert(
      input.fileIds.slice(0, 200).map((file_id) => ({ task_id: input.taskId, file_id, section: input.section, created_by: me.id })),
      { onConflict: "task_id,file_id", ignoreDuplicates: true },
    );
    if (error) return { error: error.code === "42501" ? "You can't link files on this task" : friendly(error) };
  }
  // Whole folders are linked live: the task shows what is in them now and anything added later.
  if (folderIds.length) {
    const { error } = await supabase.from("task_vault_folder_links").upsert(
      folderIds.slice(0, 50).map((folder_id) => ({ task_id: input.taskId, folder_id, section: input.section, created_by: me.id })),
      { onConflict: "task_id,folder_id", ignoreDuplicates: true },
    );
    if (error) return { error: error.code === "42501" ? "You can't link folders on this task" : friendlyFolders(error) };
  }
  return done();
}

const friendlyFolders = (e: { code?: string; message: string }) =>
  e.code === "42P01" || e.code === "PGRST205"
    ? "Linking whole folders needs a one-time database update: run supabase/migrations/0014_vault_folder_links.sql in the Supabase SQL Editor."
    : friendly(e);

export async function unlinkVaultFolder(input: { taskId: string; folderId: string }) {
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("task_vault_folder_links")
    .delete({ count: "exact" })
    .eq("task_id", input.taskId)
    .eq("folder_id", input.folderId);
  if (error) return { error: friendlyFolders(error) };
  if (!count) return { error: "You can't change this task's files" };
  return done();
}

export async function unlinkVaultFile(input: { taskId: string; fileId: string }) {
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("task_vault_links")
    .delete({ count: "exact" })
    .eq("task_id", input.taskId)
    .eq("file_id", input.fileId);
  if (error) return { error: friendly(error) };
  if (!count) return { error: "You can't change this task's files" };
  return done();
}

// ---------------------------------------------------------------------------
// Logins
// ---------------------------------------------------------------------------

type LoginInput = {
  id?: string;
  clientId: string;
  platform: string;
  username: string;
  /** undefined keeps the saved password; "" clears it. */
  password?: string;
  url: string;
  notes: string;
};

export async function saveLogin(input: LoginInput) {
  const me = await team();
  if (!me?.role?.view_logins) return { error: "Your role can't edit logins" };
  const platform = input.platform.trim().slice(0, 80);
  if (!platform) return { error: "Enter the platform or site" };
  let url: string | null = null;
  if (input.url.trim()) {
    const u = cleanUrl(input.url);
    if ("error" in u) return u;
    url = u.url;
  }
  const row: Record<string, unknown> = {
    platform,
    username: input.username.trim().slice(0, 200) || null,
    url,
    notes: input.notes.trim().slice(0, 2000) || null,
    updated_by: me.id,
    updated_at: new Date().toISOString(),
  };
  if (input.password !== undefined) {
    if (input.password && !vaultKeyConfigured()) return { error: NO_KEY };
    row.secret = input.password ? encryptSecret(input.password.slice(0, 1000)) : null;
  }
  const supabase = await createClient();
  const { error } = input.id
    ? await supabase.from("client_logins").update(row).eq("id", input.id)
    : await supabase.from("client_logins").insert({ ...row, client_id: input.clientId, created_by: me.id });
  if (error) return { error: friendly(error) };
  return done();
}

export async function deleteLogin(id: string) {
  const me = await team();
  if (!me?.role?.view_logins) return { error: "Your role can't edit logins" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("client_logins").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: "Login not found" };
  return done();
}

/** The password, for Reveal and Copy. Row-level security decides who may read it. Never logged. */
export async function revealLogin(id: string) {
  const me = await team();
  if (!me?.role?.view_logins) return { error: "Your role can't see logins" };
  if (!vaultKeyConfigured()) return { error: NO_KEY };
  const supabase = await createClient();
  const { data } = await supabase.from("client_logins").select("secret").eq("id", id).maybeSingle();
  if (!data) return { error: "Login not found" };
  if (!data.secret) return { password: "" };
  try {
    return { password: decryptSecret(data.secret) };
  } catch {
    return { error: "This password can't be read with the current VAULT_ENCRYPTION_KEY. Was the key changed?" };
  }
}
