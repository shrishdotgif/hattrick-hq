"use client";

import { useState, useTransition } from "react";
import { addComment, deleteComment, setCommentResolved } from "@/app/actions/comments";
import type { Comment, Profile } from "@/lib/types";
import { timeAgo } from "@/lib/dates";
import { Avatar } from "./badges";
import { MentionInput, encodeMentions } from "./mention-input";
import { RichBody } from "./rich-body";
import { CornerDownRight, Eye, Lock, MessageSquare } from "lucide-react";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role" | "kind">;

export function CommentThread({
  taskId,
  comments,
  people,
  me,
  canChooseVisibility,
  defaultVisibility = "internal",
}: {
  taskId: string;
  comments: Comment[];
  people: Person[];
  me: Pick<Profile, "id" | "kind">;
  canChooseVisibility: boolean;
  defaultVisibility?: "internal" | "client";
}) {
  const [tab, setTab] = useState<"internal" | "client">(canChooseVisibility ? defaultVisibility : "client");
  const byId = new Map(people.map((p) => [p.id, p]));
  const visible = comments.filter((c) => c.visibility === tab);
  const roots = visible.filter((c) => !c.parent_id);
  const replies = (id: string) => visible.filter((c) => c.parent_id === id);
  // On the client board, only mention people who can see it (everyone); internal: team only.
  const mentionable = people.filter((p) => p.id !== me.id && (tab === "client" || p.kind === "team"));

  return (
    <div>
      {canChooseVisibility && (
        <div className="seg mb-4 flex w-full">
          {(["internal", "client"] as const).map((v) => (
            <button key={v} onClick={() => setTab(v)} data-active={tab === v} className="seg-item flex-1">
              {v === "internal" ? <Lock className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {v === "internal" ? "Internal" : "Client board"}
              <span className="count bg-zinc-900/5 text-zinc-500">{comments.filter((c) => c.visibility === v).length}</span>
            </button>
          ))}
        </div>
      )}
      {tab === "client" && canChooseVisibility && (
        <p className="mb-4 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 ring-1 ring-amber-600/15 ring-inset">
          <Eye className="h-3.5 w-3.5 shrink-0" /> The client can see everything on this board.
        </p>
      )}
      <div className="space-y-4">
        {roots.length === 0 && (
          <div className="flex flex-col items-center py-6 text-center">
            <MessageSquare className="mb-2 h-5 w-5 text-zinc-300" />
            <p className="text-sm font-medium text-zinc-700">No comments yet</p>
            <p className="text-xs text-zinc-500">Start the conversation below. Use @ to mention someone.</p>
          </div>
        )}
        {roots.map((c) => (
          <div key={c.id}>
            <CommentItem c={c} author={byId.get(c.author_id)} me={me} />
            <div className="ml-[22px] mt-1 space-y-1 border-l-2 border-zinc-100 pl-4">
              {replies(c.id).map((r) => (
                <CommentItem key={r.id} c={r} author={byId.get(r.author_id)} me={me} />
              ))}
              <Composer taskId={taskId} visibility={tab} people={mentionable} parentId={c.id} compact />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-5 border-t border-zinc-100 pt-4">
        <Composer taskId={taskId} visibility={tab} people={mentionable} />
      </div>
    </div>
  );
}

export function CommentItem({
  c,
  author,
  me,
  extra,
  onClick,
  active,
}: {
  c: Comment;
  author: Person | undefined;
  me: Pick<Profile, "id" | "kind">;
  extra?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
}) {
  const [pending, start] = useTransition();
  const name = author ? author.full_name || author.email.split("@")[0] : "Hattrick team";
  return (
    <div
      onClick={onClick}
      className={`group flex gap-3 rounded-lg p-2 transition ${onClick ? "cursor-pointer hover:bg-zinc-50" : ""} ${active ? "bg-brand-50/70 ring-1 ring-brand-200" : ""} ${c.resolved ? "opacity-50" : ""}`}
    >
      <Avatar profile={author ?? null} size={28} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-x-2 text-xs">
          <span className="font-semibold text-zinc-900">{name}</span>
          {author?.kind === "client" && <span className="chip bg-amber-50 px-1.5 py-0 text-[10px] text-amber-800 ring-amber-600/20">Client</span>}
          {extra}
          <span className="text-zinc-400">{timeAgo(c.created_at)}</span>
          <span className="ml-auto hidden gap-2 group-hover:flex">
            {(me.kind === "team" || c.author_id === me.id) && !c.parent_id && (
              <button
                disabled={pending}
                className="text-zinc-500 hover:text-zinc-900"
                onClick={(e) => {
                  e.stopPropagation();
                  start(async () => void (await setCommentResolved(c.id, !c.resolved)));
                }}
              >
                {c.resolved ? "Reopen" : "Resolve"}
              </button>
            )}
            {c.author_id === me.id && (
              <button
                disabled={pending}
                className="text-zinc-500 hover:text-rose-600"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm("Delete this comment?")) start(async () => void (await deleteComment(c.id)));
                }}
              >
                Delete
              </button>
            )}
          </span>
        </div>
        <RichBody body={c.body} />
      </div>
    </div>
  );
}

export function Composer({
  taskId,
  visibility,
  people,
  parentId,
  compact,
  assetVersionId,
  getAnnotation,
  onPosted,
  placeholder,
}: {
  taskId: string;
  visibility: "internal" | "client";
  people: Person[];
  parentId?: string;
  compact?: boolean;
  assetVersionId?: string;
  getAnnotation?: () => Partial<{ timecode: number; frame: number; pos_x: number; pos_y: number; drawing: Comment["drawing"] }>;
  onPosted?: () => void;
  placeholder?: string;
}) {
  const [body, setBody] = useState("");
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState(!compact);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    if (!body.trim()) return;
    start(async () => {
      const res = await addComment({
        task_id: taskId,
        body: encodeMentions(body, picked),
        visibility,
        parent_id: parentId ?? null,
        asset_version_id: assetVersionId ?? null,
        ...(getAnnotation?.() ?? {}),
      });
      if ("error" in res && res.error) setError(res.error);
      else {
        setBody("");
        setPicked([]);
        setError(null);
        if (compact) setOpen(false);
        onPosted?.();
      }
    });
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="ml-2 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900">
        <CornerDownRight className="h-3 w-3" /> Reply
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <MentionInput value={body} onChange={setBody} onPick={(p) => setPicked((x) => [...x, p])} people={people} onSubmit={submit} autoFocus={compact} placeholder={placeholder} />
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={submit} disabled={pending || !body.trim()} className={`btn ${compact ? "btn-sm" : ""}`}>
          {pending ? "Posting…" : parentId ? "Reply" : "Comment"}
        </button>
        {compact && (
          <button onClick={() => setOpen(false)} className="btn-ghost btn-sm">
            Cancel
          </button>
        )}
        <span className="hidden text-xs text-zinc-400 sm:inline">
          <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1 font-sans text-[10px]">⌘</kbd> +{" "}
          <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1 font-sans text-[10px]">Enter</kbd> to send
        </span>
        {error && <span className="text-xs text-rose-600">{error}</span>}
      </div>
    </div>
  );
}
