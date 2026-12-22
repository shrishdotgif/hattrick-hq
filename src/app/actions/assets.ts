"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getMe } from "@/lib/auth";
import { deliverPush } from "@/lib/push";
import { headers } from "next/headers";
import { signUpload, storageConfigured, deleteObject, explainUploadFailure } from "@/lib/storage";

const MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
const MAX_DOC_BYTES = 200 * 1024 * 1024; // 200 MB for PDFs

/** Some phones report no type for a PDF, so the name counts too. */
const isPdf = (mime: string, filename = "") => mime === "application/pdf" || (!mime && /\.pdf$/i.test(filename));
const kindOf = (mime: string, filename = ""): "image" | "video" | "document" | null =>
  isPdf(mime, filename) ? "document" : mime.startsWith("video/") ? "video" : mime.startsWith("image/") ? "image" : null;

export async function requestUpload(input: { taskId: string; filename: string; mime: string; size: number }) {
  const me = await getMe();
  if (me.kind !== "team") return { error: "Only the team can upload" };
  if (!storageConfigured()) return { error: "File storage is not configured yet (see README: Cloudflare R2)" };
  const kind = kindOf(input.mime, input.filename);
  if (!kind) return { error: "Only images, videos and PDFs can be deliverables. Put other files under Files & links." };
  if (kind === "document" && input.size > MAX_DOC_BYTES) return { error: "PDF is larger than 200 MB" };
  if (input.size > MAX_BYTES) return { error: "File is larger than 5 GB" };
  const supabase = await createClient();
  const { data: task } = await supabase.from("tasks").select("id").eq("id", input.taskId).single();
  if (!task) return { error: "Task not found" };
  const safe = input.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const key = `tasks/${input.taskId}/${crypto.randomUUID()}-${safe}`;
  const url = await signUpload(key);
  return { url, key };
}

// The browser hides why an upload was blocked; ask the bucket from the server instead.
export async function diagnoseUpload(input: { url: string; mime: string }) {
  const me = await getMe();
  if (me.kind !== "team") return { message: null };
  const h = await headers();
  const origin = h.get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") ?? "";
  try {
    return { message: await explainUploadFailure(input.url, origin, input.mime) };
  } catch {
    return { message: null };
  }
}

export async function finalizeUpload(input: {
  taskId: string;
  assetId?: string | null;
  title: string;
  key: string;
  mime: string;
  size: number;
  fps?: number;
  /** PDFs: number of pages and the picture of page 1 uploaded beside the file. */
  pageCount?: number | null;
  thumbKey?: string | null;
}) {
  const me = await getMe();
  const prefix = `tasks/${input.taskId}/`;
  if (!input.key.startsWith(prefix) || (input.thumbKey && !input.thumbKey.startsWith(prefix))) return { error: "Invalid upload" };
  const kind = kindOf(input.mime, input.key);
  if (!kind) return { error: "Only images, videos and PDFs can be deliverables" };
  const mime = kind === "document" ? "application/pdf" : input.mime;
  const supabase = await createClient();
  let assetId = input.assetId ?? null;
  if (assetId) {
    const { data: existing } = await supabase.from("assets").select("kind").eq("id", assetId).single();
    if (existing && (existing.kind === "document") !== (kind === "document"))
      return { error: existing.kind === "document" ? "A new version of a PDF must be a PDF" : "A PDF can't be a new version of an image or video. Upload it as its own deliverable." };
  }
  if (!assetId) {
    const { data: asset, error } = await supabase
      .from("assets")
      .insert({
        task_id: input.taskId,
        title: input.title || "Untitled",
        kind,
        created_by: me.id,
      })
      .select("id")
      .single();
    if (error) return { error: error.message };
    assetId = asset.id;
  } else {
    // A new version re-opens review.
    await supabase.from("assets").update({ status: "in_review" }).eq("id", assetId);
  }
  const { data: last } = await supabase
    .from("asset_versions")
    .select("version")
    .eq("asset_id", assetId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase.from("asset_versions").insert({
    asset_id: assetId,
    version: (last?.version ?? 0) + 1,
    storage_key: input.key,
    mime,
    size_bytes: input.size,
    fps: input.fps && input.fps > 0 ? input.fps : 30,
    ...(kind === "document" ? { page_count: input.pageCount && input.pageCount > 0 ? Math.round(input.pageCount) : null, thumb_key: input.thumbKey ?? null } : {}),
    created_by: me.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, assetId };
}

export async function setAssetStatus(assetId: string, status: "in_review" | "changes_requested" | "approved") {
  const me = await getMe();
  const supabase = await createClient();
  const { error } =
    me.kind === "team"
      ? await supabase.from("assets").update({ status }).eq("id", assetId)
      : status === "in_review"
        ? { error: { message: "Not allowed" } }
        : await supabase.rpc("client_decide_asset", { aid: assetId, decision: status });
  if (error) return { error: error.message };
  // A reviewer flagging a file during internal review sends the whole task back.
  if (me.kind === "team" && status === "changes_requested") {
    const { data: a } = await supabase.from("assets").select("task:tasks(id,status,reviewer_ids)").eq("id", assetId).single();
    const task = (a?.task ?? null) as unknown as { id: string; status: string; reviewer_ids: string[] } | null;
    if (task?.status === "internal_review" && task.reviewer_ids?.includes(me.id)) {
      await supabase.rpc("review_decide", { kind: "task", tid: task.id, decision: "changes_requested", note: null });
      await deliverPush();
    }
  }
  if (me.kind === "client") await deliverPush();
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function renameAsset(assetId: string, title: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("assets").update({ title }).eq("id", assetId);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteAsset(assetId: string) {
  const supabase = await createClient();
  const { data: versions } = await supabase.from("asset_versions").select("storage_key, thumb_key").eq("asset_id", assetId);
  const { error, count } = await supabase.from("assets").delete({ count: "exact" }).eq("id", assetId);
  if (error) return { error: error.message };
  if (count && versions) {
    const keys = versions.flatMap((v) => [v.storage_key, v.thumb_key].filter((k): k is string => !!k));
    await Promise.allSettled(keys.map((k) => deleteObject(k)));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
