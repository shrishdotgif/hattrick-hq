"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getMe } from "@/lib/auth";
import { deleteObject, signUpload, storageConfigured } from "@/lib/storage";

// The browser shrinks the picture to a small square before upload, so this is generous.
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
const NEEDS_MIGRATION =
  "Profile pictures need a one-time database update: run supabase/migrations/0012_profile_pictures.sql in the Supabase SQL Editor.";

/** You can change your own picture; people whose role manages the team can change anyone's. */
async function canEdit(profileId: string) {
  const me = await getMe();
  return me.id === profileId || (me.kind === "team" && !!me.role?.manage_team);
}

/** A signed link the browser uses to upload a new profile picture straight to storage. */
export async function requestAvatarUpload(profileId: string, input: { mime: string; size: number }) {
  if (!(await canEdit(profileId))) return { error: "You can only change your own picture" };
  if (!storageConfigured()) return { error: "File storage is not configured yet (see README: Cloudflare R2)" };
  const ext = AVATAR_TYPES[input.mime];
  if (!ext) return { error: "Use a PNG, JPG or WebP image" };
  if (input.size > AVATAR_MAX_BYTES) return { error: "Picture must be under 2 MB" };
  const key = `avatars/${profileId}/${crypto.randomUUID()}.${ext}`;
  return { url: await signUpload(key), key };
}

/** Saves a freshly uploaded picture (key) or removes it (null), then tidies up the old file. */
export async function saveAvatar(profileId: string, key: string | null) {
  if (!(await canEdit(profileId))) return { error: "You can only change your own picture" };
  if (key && !new RegExp(`^avatars/${profileId}/[0-9a-f-]{36}\\.(webp|jpg|png)$`).test(key)) {
    return { error: "Invalid picture upload" };
  }
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase.from("profiles").select("avatar_key").eq("id", profileId).maybeSingle();
  if (readError) return { error: readError.code === "42703" ? NEEDS_MIGRATION : readError.message };
  if (!current) return { error: "Person not found" };

  const version = key ? key.split("/").pop()!.slice(0, 8) : "";
  const { data: updated, error } = await supabase
    .from("profiles")
    .update({ avatar_key: key, avatar_url: key ? `/api/avatar/${profileId}?v=${version}` : null })
    .eq("id", profileId)
    .select("id");
  if (error) return { error: error.code === "42703" || error.code === "PGRST204" ? NEEDS_MIGRATION : error.message };
  if (!updated?.length) return { error: "You can only change your own picture" };

  // Not worth failing the save over.
  if (current.avatar_key && current.avatar_key !== key) await deleteObject(current.avatar_key).catch(() => {});
  revalidatePath("/", "layout");
  return { ok: true, avatar_url: key ? `/api/avatar/${profileId}?v=${version}` : null };
}
