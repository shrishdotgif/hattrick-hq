"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getMe } from "@/lib/auth";
import { deleteObject, signUpload, storageConfigured } from "@/lib/storage";

const MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
const NEEDS_MIGRATION = "Files need a one-time database update: run supabase/migrations/0005_task_fields.sql in the Supabase SQL Editor.";
const friendly = (e: { code?: string; message: string }) =>
  e.code === "42P01" || e.code === "PGRST205" ? NEEDS_MIGRATION : e.message;

/** A signed link the browser uploads one client file or attachment to (any file type). */
export async function requestFileUpload(input: { taskId: string; filename: string; size: number }) {
  const me = await getMe();
  if (me.kind !== "team") return { error: "Only the team can upload" };
  if (!me.role?.upload_files) return { error: "Your role can't upload files" };
  if (!storageConfigured()) return { error: "File storage is not configured yet (see README: Cloudflare R2)" };
  if (input.size > MAX_BYTES) return { error: "File is larger than 5 GB" };
  const supabase = await createClient();
  const { data: task } = await supabase.from("tasks").select("id").eq("id", input.taskId).single();
  if (!task) return { error: "Task not found" };
  const safe = input.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const key = `tasks/${input.taskId}/files/${crypto.randomUUID()}-${safe}`;
  return { url: await signUpload(key), key };
}

export async function saveFile(input: {
  taskId: string;
  kind: "client" | "attachment";
  name: string;
  key: string;
  mime: string;
  size: number;
}) {
  const me = await getMe();
  if (!input.key.startsWith(`tasks/${input.taskId}/files/`)) return { error: "Invalid upload" };
  const supabase = await createClient();
  const { error } = await supabase.from("task_files").insert({
    task_id: input.taskId,
    kind: input.kind,
    name: input.name.slice(0, 200) || "Untitled",
    storage_key: input.key,
    mime: input.mime || null,
    size_bytes: input.size,
    created_by: me.id,
  });
  if (error) return { error: friendly(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function addLink(input: { taskId: string; url: string; name?: string }) {
  const me = await getMe();
  let url = input.url.trim();
  if (!url) return { error: "Paste a link" };
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
  try {
    const u = new URL(url);
    if (!["http:", "https:"].includes(u.protocol)) return { error: "Only web links (https://…) can be added" };
  } catch {
    return { error: "That doesn't look like a link" };
  }
  const name = (input.name ?? "").trim() || url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 120);
  const supabase = await createClient();
  const { error } = await supabase
    .from("task_files")
    .insert({ task_id: input.taskId, kind: "link", name, url, created_by: me.id });
  if (error) return { error: friendly(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function renameFile(id: string, name: string) {
  const clean = name.trim().slice(0, 200);
  if (!clean) return { error: "Name can't be empty" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("task_files").update({ name: clean }, { count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: "Your role can't change this" };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteFile(id: string) {
  const supabase = await createClient();
  const { data: f } = await supabase.from("task_files").select("storage_key").eq("id", id).maybeSingle();
  const { error, count } = await supabase.from("task_files").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: "Your role can't delete this" };
  if (f?.storage_key) await deleteObject(f.storage_key).catch(() => {});
  revalidatePath("/", "layout");
  return { ok: true };
}
