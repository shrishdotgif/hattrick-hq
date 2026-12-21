"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/auth";
import { deleteObject, signUpload, storageConfigured } from "@/lib/storage";

const NEEDS_MIGRATION =
  "Workspace branding needs a one-time database update: run supabase/migrations/0015_workspace_branding.sql in the Supabase SQL Editor.";
const MISSING = new Set(["42P01", "42703", "PGRST204", "PGRST205"]);

const LIMITS = {
  logo: { bytes: 2 * 1024 * 1024, label: "Logo must be under 2 MB", types: /^image\/(png|jpe?g|webp|gif|svg\+xml)$/ },
  favicon: { bytes: 512 * 1024, label: "Icon must be under 512 KB", types: /^image\/(png|jpe?g|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon)$/ },
} as const;
const EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/webp": "webp", "image/gif": "gif",
  "image/svg+xml": "svg", "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico",
};

/** A signed link the browser uses to upload a new workspace logo or favicon straight to storage. */
export async function requestBrandingUpload(kind: "logo" | "favicon", input: { mime: string; size: number }) {
  await requirePerm("manage_team");
  if (!storageConfigured()) return { error: "File storage is not configured yet (see README: Cloudflare R2)" };
  const limit = LIMITS[kind];
  if (!limit) return { error: "Unknown upload" };
  if (!limit.types.test(input.mime)) {
    return { error: kind === "logo" ? "Use a PNG, JPG, WebP, GIF or SVG image" : "Use a PNG, ICO, SVG, JPG or WebP image" };
  }
  if (input.size > limit.bytes) return { error: limit.label };
  const key = `branding/${kind}-${crypto.randomUUID()}.${EXT[input.mime]}`;
  return { url: await signUpload(key), key };
}

/** "keep" leaves a file as it is, "" removes it, anything else is a freshly uploaded file. */
function pickKey(value: FormDataEntryValue | null, kind: "logo" | "favicon", current: string | null) {
  const v = String(value ?? "keep");
  if (v === "keep") return { key: current };
  if (!v) return { key: null };
  if (!new RegExp(`^branding/${kind}-[0-9a-f-]{36}\\.(png|jpg|webp|gif|svg|ico)$`).test(v)) return { error: "Invalid upload" };
  return { key: v };
}

/** Saves the Workspace tab: name, subtitle, logo and favicon. */
export async function saveBranding(form: FormData) {
  const me = await requirePerm("manage_team");
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (name.length > 60) return { error: "Keep the name under 60 characters" };
  const tagline = String(form.get("tagline") ?? "").trim().replace(/\s+/g, " ");
  if (tagline.length > 80) return { error: "Keep the subtitle under 80 characters" };

  const supabase = await createClient();
  const { data: current, error: readError } = await supabase
    .from("workspace_branding")
    .select("logo_key,favicon_key")
    .maybeSingle();
  if (readError) return { error: readError.code && MISSING.has(readError.code) ? NEEDS_MIGRATION : readError.message };
  if (!current) return { error: NEEDS_MIGRATION };

  const logo = pickKey(form.get("logo_key"), "logo", current.logo_key);
  const favicon = pickKey(form.get("favicon_key"), "favicon", current.favicon_key);
  if ("error" in logo || "error" in favicon) return { error: "Invalid upload" };

  const { data: updated, error } = await supabase
    .from("workspace_branding")
    .update({
      name: name || null,
      tagline,
      show_name: form.get("show_name") !== "false",
      logo_key: logo.key,
      favicon_key: favicon.key,
      updated_at: new Date().toISOString(),
      updated_by: me.id,
    })
    .eq("id", true)
    .select("id");
  if (error) return { error: error.code && MISSING.has(error.code) ? NEEDS_MIGRATION : error.message };
  if (!updated?.length) return { error: "Your role can't change the workspace branding" };

  // Tidy up replaced files; not worth failing the save over.
  for (const [old, now] of [[current.logo_key, logo.key], [current.favicon_key, favicon.key]] as const) {
    if (old && old !== now) await deleteObject(old).catch(() => {});
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
