"use client";

import { useState, useTransition } from "react";
import { addComment, deleteComment, setCommentResolved } from "@/app/actions/comments";
import type { Comment, Profile } from "@/lib/types";
import { timeAgo } from "@/lib/dates";
import { Avatar } from "./badges";
import { MentionInput, encodeMentions } from "./mention-input";
import { RichBody } from "./rich-body";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role" | "kind">;

export function CommentThread({
  taskId,
  comments,
  people,
  me,
  canChooseVisibility,
  defaultVisibility = "internal",
  readOnly = false,
  canDeleteOthers = false,
}: {
  taskId: string;
  comments: Comment[];
  people: Person[];
  me: Pick<Profile, "id" | "kind">;
  canChooseVisibility: boolean;
  defaultVisibility?: "internal" | "client";
  /** Client-view preview: show the thread without reply boxes. */
  readOnly?: boolean;
  /** The signed-in person's role may delete other people's comments. */
  canDeleteOthers?: boolean;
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
        <div className="mb-4 flex gap-1 rounded-lg bg-zinc-100 p-1 text-sm">
          {(["internal", "client"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setTab(v)}
              className={`flex-1 rounded-md px-3 py-1.5 font-medium ${tab === v ? "bg-white shadow-sm" : "text-zinc-500"}`}
            >
              {v === "internal" ? "Internal comments" : "Client board"}
              <span className="ml-1.5 text-xs text-zinc-400">{comments.filter((c) => c.visibility === v).length}</span>
            </button>
          ))}
        </div>
      )}
      {tab === "client" && canChooseVisibility && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          The client can see everything on this board.
        </p>
      )}
      <div className="space-y-4">
        {roots.length === 0 && <p className="text-sm text-zinc-400">No comments yet.</p>}
        {roots.map((c) => (
          <div key={c.id}>
            <CommentItem c={c} author={byId.get(c.author_id)} me={me} canDeleteOthers={canDeleteOthers} />
            <div className="ml-9 mt-2 space-y-2 border-l border-zinc-100 pl-3">
              {replies(c.id).map((r) => (
                <CommentItem key={r.id} c={r} author={byId.get(r.author_id)} me={me} canDeleteOthers={canDeleteOthers} />
              ))}
              {!readOnly && <Composer taskId={taskId} visibility={tab} people={mentionable} parentId={c.id} compact />}
            </div>
          </div>
        ))}
      </div>
      {readOnly ? (
        <p className="mt-5 rounded-lg bg-zinc-100 px-3 py-2 text-xs text-zinc-500">Preview: the client writes comments here.</p>
      ) : (
        <div className="mt-5">
          <Composer taskId={taskId} visibility={tab} people={mentionable} />
        </div>
      )}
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
  canDeleteOthers = false,
}: {
  c: Comment;
  author: Person | undefined;
  me: Pick<Profile, "id" | "kind">;
  extra?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  canDeleteOthers?: boolean;
}) {
  const [pending, start] = useTransition();
  const name = author ? author.full_name || author.email.split("@")[0] : "Hattrick team";
  return (
    <div
      onClick={onClick}
      className={`group flex gap-2.5 rounded-lg p-1.5 ${onClick ? "cursor-pointer hover:bg-zinc-50" : ""} ${active ? "bg-indigo-50/60 ring-1 ring-indigo-200" : ""} ${c.resolved ? "opacity-50" : ""}`}
    >
      <Avatar profile={author ?? null} size={26} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 text-xs">
          <span className="font-semibold text-zinc-900">{name}</span>
          {author?.kind === "client" && <span className="chip bg-amber-100 text-amber-800">Client</span>}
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
            {(c.author_id === me.id || canDeleteOthers) && (
              <button
                disabled={pending}
                className="text-zinc-500 hover:text-red-600"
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
      <button onClick={() => setOpen(true)} className="text-xs font-medium text-zinc-500 hover:text-zinc-900">
        Reply
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <MentionInput value={body} onChange={setBody} onPick={(p) => setPicked((x) => [...x, p])} people={people} onSubmit={submit} autoFocus={compact} placeholder={placeholder} />
      <div className="flex items-center gap-2">
        <button onClick={submit} disabled={pending || !body.trim()} className="btn">
          {pending ? "Posting…" : parentId ? "Reply" : "Comment"}
        </button>
        {compact && (
          <button onClick={() => setOpen(false)} className="btn-ghost">
            Cancel
          </button>
        )}
        <span className="text-xs text-zinc-400">⌘/Ctrl + Enter to send</span>
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
    </div>
  );
}
