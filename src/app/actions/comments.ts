"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getMe, displayName } from "@/lib/auth";
import { sendEmail, siteUrl, escapeHtml } from "@/lib/email";
import { plainBody } from "@/lib/mentions";
import { deliverPush } from "@/lib/push";
import type { Stroke } from "@/lib/types";

export type NewComment = {
  task_id: string;
  body: string;
  visibility: "internal" | "client";
  asset_version_id?: string | null;
  parent_id?: string | null;
  timecode?: number | null;
  frame?: number | null;
  page?: number | null;
  pos_x?: number | null;
  pos_y?: number | null;
  drawing?: Stroke[] | null;
};

export async function addComment(input: NewComment) {
  const me = await getMe();
  const body = input.body.trim();
  if (!body) return { error: "Comment is empty" };
  const visibility = me.kind === "client" ? "client" : input.visibility;
  const supabase = await createClient();
  const { data: comment, error } = await supabase
    .from("comments")
    .insert({
      task_id: input.task_id,
      body,
      visibility,
      author_id: me.id,
      asset_version_id: input.asset_version_id ?? null,
      parent_id: input.parent_id ?? null,
      timecode: input.timecode ?? null,
      frame: input.frame ?? null,
      ...(input.page ? { page: Math.max(1, Math.round(input.page)) } : {}),
      pos_x: input.pos_x ?? null,
      pos_y: input.pos_y ?? null,
      drawing: input.drawing && input.drawing.length ? input.drawing : null,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  // Email everyone the database notified (mentions, and assignee for client comments).
  const { data: recipients } = await supabase.rpc("comment_email_recipients", { cid: comment.id });
  const { data: task } = await supabase.from("tasks").select("title").eq("id", input.task_id).single();
  if (recipients?.length && task) {
    for (const r of recipients as { email: string; kind: string; type: string }[]) {
      const link = siteUrl(r.kind === "client" ? `/portal/posts/${input.task_id}` : `/tasks/${input.task_id}`);
      await sendEmail(
        [r.email],
        r.type === "mention"
          ? `${displayName(me)} mentioned you on "${task.title}"`
          : `${displayName(me)} commented on "${task.title}"`,
        `<p><strong>${escapeHtml(displayName(me))}</strong> wrote on <strong>${escapeHtml(task.title)}</strong>:</p>
         <blockquote style="border-left:3px solid #ddd;padding-left:12px;color:#333">${escapeHtml(plainBody(body))}</blockquote>
         <p><a href="${link}">Open in Hattrick HQ</a></p>`,
      );
    }
  }
  await deliverPush();
  revalidatePath("/", "layout");
  return { ok: true, id: comment.id };
}

export async function setCommentResolved(id: string, resolved: boolean) {
  const supabase = await createClient();
  const { error, count } = await supabase.from("comments").update({ resolved }, { count: "exact" }).eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Only the person who wrote it, an Admin or a Manager can resolve this comment" };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteComment(id: string) {
  const supabase = await createClient();
  const { error, count } = await supabase.from("comments").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Your role can't delete this comment" };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function editComment(id: string, body: string) {
  const text = body.trim();
  if (!text) return { error: "Comment is empty" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("comments").update({ body: text }, { count: "exact" }).eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Only the person who wrote a comment can edit it" };
  await deliverPush();
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Add my reaction, or take it away if I already reacted with that emoji. */
export async function toggleReaction(commentId: string, emoji: string) {
  const me = await getMe();
  const e = emoji.trim().slice(0, 16);
  if (!e) return { error: "Pick an emoji" };
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("comment_reactions")
    .select("emoji")
    .eq("comment_id", commentId)
    .eq("user_id", me.id)
    .eq("emoji", e)
    .maybeSingle();
  const { error } = existing
    ? await supabase.from("comment_reactions").delete().eq("comment_id", commentId).eq("user_id", me.id).eq("emoji", e)
    : await supabase.from("comment_reactions").insert({ comment_id: commentId, user_id: me.id, emoji: e });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}
