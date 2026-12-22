"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { displayName, getMe } from "@/lib/auth";
import { deleteObject, signUpload, storageConfigured } from "@/lib/storage";
import { deliverPush } from "@/lib/push";
import { escapeHtml, sendEmail, siteUrl } from "@/lib/email";
import { cleanUrl, linkName } from "@/lib/web-link";

/*
 * What a client can add from the portal: files and links on their posts, and files, links and
 * folders in their "Client uploads" vault folder. The database (0021) decides who may add,
 * see and delete what; the checks here only give clearer messages.
 */

/** Where something goes: one of the client's posts, or their vault (null folder = top of Client uploads). */
export type Target = { taskId: string } | { clientId: string; folderId: string | null };

const MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
const NOT_READY = "Adding files isn't switched on yet. Please ask the Hattrick team.";
const isId = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
const badTarget = (t: Target) => ("taskId" in t ? !isId(t.taskId) : !isId(t.clientId) || (t.folderId !== null && !isId(t.folderId)));

function friendly(e: { code?: string; message: string }, t?: Target) {
  // Before 0021 has run: missing function, column or table.
  if (["PGRST202", "PGRST204", "PGRST205", "42883", "42703", "42P01"].includes(e.code ?? "")) return NOT_READY;
  if (e.code === "42501")
    return t && "taskId" in t
      ? "Files can't be added to this post any more. Leave a comment instead."
      : "You can't add files here.";
  return e.message;
}

async function client() {
  const me = await getMe();
  return me.kind === "client" ? me : null;
}

const prefixFor = (t: Target) => ("taskId" in t ? `tasks/${t.taskId}/files/` : `clients/${t.clientId}/vault/`);

/** The client's own uploads folder, made on first use. */
async function uploadsFolder(clientId: string): Promise<{ id: string } | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("client_uploads_folder", { cid: clientId });
  return error ? { error: friendly(error) } : { id: data as string };
}

export async function requestClientUpload(input: { target: Target; filename: string; size: number }) {
  if (!(await client())) return { error: "Only clients can add files here" };
  if (badTarget(input.target)) return { error: "Not found" };
  if (!storageConfigured()) return { error: NOT_READY };
  if (input.size > MAX_BYTES) return { error: "File is larger than 5 GB" };
  const supabase = await createClient();
  if ("taskId" in input.target) {
    const { data: ok, error } = await supabase.rpc("client_can_add_to_task", { tid: input.target.taskId });
    if (error) return { error: friendly(error) };
    if (!ok) return { error: friendly({ code: "42501", message: "" }, input.target) };
  } else {
    const root = await uploadsFolder(input.target.clientId);
    if ("error" in root) return root;
  }
  const safe = input.filename.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.{2,}/g, ".").slice(-80);
  const key = `${prefixFor(input.target)}${crypto.randomUUID()}-${safe}`;
  return { url: await signUpload(key), key };
}

type Item = { name: string; url?: string; storage_key?: string; mime?: string | null; size_bytes?: number };

async function add(target: Target, kind: "file" | "link", item: Item, by: string) {
  const supabase = await createClient();
  if ("taskId" in target) {
    const { error } = await supabase
      .from("task_files")
      .insert({ ...item, task_id: target.taskId, kind: kind === "link" ? "link" : "client", created_by: by });
    return error ? friendly(error, target) : null;
  }
  const folder = target.folderId ? { id: target.folderId } : await uploadsFolder(target.clientId);
  if ("error" in folder) return folder.error;
  const { error } = await supabase
    .from("client_files")
    .insert({ ...item, client_id: target.clientId, folder_id: folder.id, kind, created_by: by });
  return error ? friendly(error, target) : null;
}

export async function saveClientFile(input: { target: Target; name: string; key: string; mime: string; size: number }) {
  const me = await client();
  if (!me) return { error: "Only clients can add files here" };
  if (badTarget(input.target) || !input.key.startsWith(prefixFor(input.target))) return { error: "Invalid upload" };
  const error = await add(
    input.target,
    "file",
    { name: input.name.trim().slice(0, 200) || "Untitled", storage_key: input.key, mime: input.mime || null, size_bytes: input.size },
    me.id,
  );
  if (error) return { error };
  return done();
}

export async function addClientLink(input: { target: Target; url: string; name?: string }) {
  const me = await client();
  if (!me) return { error: "Only clients can add links here" };
  if (badTarget(input.target)) return { error: "Not found" };
  const u = cleanUrl(input.url);
  if ("error" in u) return u;
  const error = await add(input.target, "link", { name: linkName(input.name, u.url), url: u.url }, me.id);
  if (error) return { error };
  return done();
}

export async function createClientFolder(input: { clientId: string; parentId: string | null; name: string }) {
  const me = await client();
  if (!me) return { error: "Only clients can add folders here" };
  if (badTarget({ clientId: input.clientId, folderId: input.parentId })) return { error: "Not found" };
  const name = input.name.trim().slice(0, 120);
  if (!name) return { error: "Enter a folder name" };
  const parent = input.parentId ? { id: input.parentId } : await uploadsFolder(input.clientId);
  if ("error" in parent) return parent;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("client_folders")
    .insert({ client_id: input.clientId, parent_id: parent.id, name, created_by: me.id })
    .select("id")
    .single();
  if (error) return { error: friendly(error) };
  revalidatePath("/", "layout");
  return { ok: true as const, id: data.id as string };
}

/** Removes something the signed-in client added themselves. */
export async function deleteClientItem(input: { type: "task_file" | "vault_file" | "folder"; id: string }) {
  if (!(await client())) return { error: "Only clients can do this" };
  const supabase = await createClient();
  if (input.type === "folder") {
    const { data, error } = await supabase.from("client_folders").delete().eq("id", input.id).select("id");
    if (error) return { error: friendly(error) };
    if (!data?.length) return { error: "You can delete a folder you made once it's empty." };
  } else {
    const { data, error } = await supabase
      .from(input.type === "task_file" ? "task_files" : "client_files")
      .delete()
      .eq("id", input.id)
      .select("storage_key");
    if (error) return { error: friendly(error) };
    if (!data?.length)
      return {
        error:
          input.type === "task_file"
            ? "This file can't be deleted any more. Ask the Hattrick team to remove it."
            : "The Hattrick team is already using this file on a post. Ask them to remove it.",
      };
    if (data[0].storage_key) await deleteObject(data[0].storage_key).catch(() => {});
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

async function done() {
  await tellTeam();
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Push and email for what was just added. The database makes one notification per batch and hands each out once. */
async function tellTeam() {
  await deliverPush();
  try {
    const me = await getMe();
    const supabase = await createClient();
    const { data } = await supabase.rpc("claim_client_file_emails");
    const who = displayName(me);
    for (const r of (data ?? []) as { email: string; task_id: string | null; client_id: string | null; title: string; message: string }[]) {
      const where = r.task_id ? `"${r.title}"` : `the ${r.title} vault`;
      const link = siteUrl(r.task_id ? `/tasks/${r.task_id}` : `/clients/${r.client_id}?view=files`);
      await sendEmail(
        [r.email],
        `${who} added files to ${where}`,
        `<p><strong>${escapeHtml(who)}</strong> added files to ${escapeHtml(where)}, starting with <strong>${escapeHtml(r.message)}</strong>.</p>
         <p><a href="${link}">Open in Hattrick HQ</a></p>`,
      );
    }
  } catch (e) {
    console.error("Client files: email failed", e);
  }
}
