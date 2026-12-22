"use server";

import { createClient } from "@/lib/supabase/server";
import { requireTeam } from "@/lib/auth";
import { isAdminRole } from "@/lib/permissions";
import { deleteObjects, listObjects, storageConfigured, type StoredObject } from "@/lib/storage";

const NEEDS_MIGRATION =
  "Storage cleanup needs a one-time database update: run supabase/migrations/0019_storage_cleanup.sql in the Supabase SQL Editor.";
const BATCH = 500; // Supabase returns at most 1,000 rows per request

export type LeftoverFile = { key: string; name: string; size: number; modified: string | null };

async function check() {
  const me = await requireTeam();
  if (!isAdminRole(me.role)) return "Only admins can clean up storage";
  if (!storageConfigured()) return "File storage is not configured yet (see README: Cloudflare R2)";
  return null;
}

/** Of these files, the ones whose task is gone and that nothing else uses. The database decides. */
async function onlyLeftovers(objects: StoredObject[]) {
  const supabase = await createClient();
  const leftover = new Set<string>();
  for (let i = 0; i < objects.length; i += BATCH) {
    const { data, error } = await supabase.rpc("leftover_task_files", { keys: objects.slice(i, i + BATCH).map((o) => o.key) });
    if (error) throw new Error(error.code === "PGRST202" || error.code === "42883" ? NEEDS_MIGRATION : error.message);
    for (const k of data as string[]) leftover.add(k);
  }
  return objects.filter((o) => leftover.has(o.key));
}

/** Lists files that deleted tasks left in storage. Deletes nothing. */
export async function findLeftoverFiles(): Promise<{ files: LeftoverFile[] } | { error: string }> {
  const blocked = await check();
  if (blocked) return { error: blocked };
  try {
    const found = await onlyLeftovers(await listObjects("tasks/"));
    return {
      files: found.map((o) => ({
        ...o,
        // Stored as <random id>-<original name>
        name: o.key.split("/").pop()!.replace(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-/, ""),
      })),
    };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Deletes leftover files of one deleted task. Everything is checked again first. */
export async function deleteLeftoverFiles(taskId: string, keys: string[]): Promise<{ deleted: string[]; failed: number } | { error: string }> {
  const blocked = await check();
  if (blocked) return { error: blocked };
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(taskId)) return { error: "Invalid task" };
  try {
    // Only files that were on the admin's list, and only if they are still leftovers now.
    const listed = new Set(keys);
    const objects = (await listObjects(`tasks/${taskId}/`)).filter((o) => listed.has(o.key));
    const safe = (await onlyLeftovers(objects)).map((o) => o.key);
    const failed = new Set(await deleteObjects(safe));
    return { deleted: safe.filter((k) => !failed.has(k)), failed: failed.size };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
