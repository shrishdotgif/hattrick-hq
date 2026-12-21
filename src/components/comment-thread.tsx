"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { addComment, deleteComment, editComment, setCommentResolved, toggleReaction } from "@/app/actions/comments";
import type { Comment, Profile } from "@/lib/types";
import { timeAgo } from "@/lib/dates";
import { Avatar } from "./badges";
import { MentionInput, encodeMentions } from "./mention-input";
import { RichBody } from "./rich-body";
import { RequestChangesBanner, useRequestChanges } from "./review-request";
import { reviewDecide } from "@/app/actions/reviews";
import { CornerDownRight, Eye, Lock, MessageSquare, SmilePlus } from "lucide-react";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role" | "kind">;
type Me = Pick<Profile, "id" | "kind"> & { role?: Profile["role"] };

const QUICK_EMOJI = ["👍", "❤️", "😂", "🔥", "👀", "✅", "🙌", "🎉"];
const MORE_EMOJI = ["👏", "💯", "🤔", "😍", "😅", "🙏", "💡", "⚡", "🚀", "😬", "👎", "❌", "⭐", "📌", "🎬", "✨"];

/** "@[Ana](id)" back to "@Ana", with the picks needed to encode it again on save. */
function decodeMentions(body: string) {
  const picked: { id: string; name: string }[] = [];
  const text = body.replace(/@\[([^\]]*)\]\(([0-9a-fA-F-]{36})\)/g, (_m, name: string, id: string) => {
    picked.push({ id, name });
    return `@${name}`;
  });
  return { text, picked };
}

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
  me: Me;
  canChooseVisibility: boolean;
  defaultVisibility?: "internal" | "client";
  /** Client-view preview: show the thread without reply boxes. */
  readOnly?: boolean;
  /** The signed-in person's role may delete other people's comments. */
  canDeleteOthers?: boolean;
}) {
  const [tab, setTab] = useState<"internal" | "client">(canChooseVisibility ? defaultVisibility : "client");
  // "Request changes" from the Review panel: the reply goes on the internal board.
  const request = useRequestChanges(taskId);
  const [requestSeen, setRequestSeen] = useState(0);
  if (request.active && request.nonce !== requestSeen) {
    setRequestSeen(request.nonce);
    if (canChooseVisibility) setTab("internal");
  }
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
            {!readOnly && <p className="text-xs text-zinc-500">Start the conversation below. Use @ to mention someone.</p>}
          </div>
        )}
        {roots.map((c) => (
          <div key={c.id}>
            <CommentItem c={c} author={byId.get(c.author_id)} me={me} canDeleteOthers={canDeleteOthers} people={mentionable} byId={byId} readOnly={readOnly} />
            <div className="ml-[22px] mt-1 space-y-1 border-l-2 border-zinc-100 pl-4">
              {replies(c.id).map((r) => (
                <CommentItem key={r.id} c={r} author={byId.get(r.author_id)} me={me} canDeleteOthers={canDeleteOthers} people={mentionable} byId={byId} readOnly={readOnly} />
              ))}
              {!readOnly && <Composer taskId={taskId} visibility={tab} people={mentionable} parentId={c.id} compact />}
            </div>
          </div>
        ))}
      </div>
      {readOnly ? (
        <p className="mt-5 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-500 ring-1 ring-zinc-200/60 ring-inset">Preview: the client writes comments here.</p>
      ) : (
        <div className="mt-5 border-t border-zinc-100 pt-4">
          <Composer
            taskId={taskId}
            visibility={tab}
            people={mentionable}
            requestChanges={request.active && tab === "internal" ? { nonce: request.nonce, done: request.cancel } : undefined}
          />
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
  people = [],
  byId,
  readOnly = false,
}: {
  c: Comment;
  author: Person | undefined;
  me: Me;
  extra?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  canDeleteOthers?: boolean;
  /** People who can be @mentioned when editing. */
  people?: Person[];
  /** Everyone, to name who reacted. */
  byId?: Map<string, Person>;
  readOnly?: boolean;
}) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const name = author ? author.full_name || author.email.split("@")[0] : "Hattrick team";
  const mine = c.author_id === me.id;
  const canResolve = !c.parent_id && (mine || !!me.role?.resolve_comments);
  const canDelete = mine || canDeleteOthers;

  const run = (fn: () => Promise<{ error?: string } | { ok: boolean }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if ("error" in r && r.error) setError(r.error);
      else {
        setError(null);
        after?.();
      }
    });

  function save() {
    if (!draft.trim()) return;
    run(() => editComment(c.id, encodeMentions(draft, picked)), () => setEditing(false));
  }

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
          <span className="text-zinc-400">
            {timeAgo(c.created_at)}
            {c.edited_at && <span title={`Edited ${timeAgo(c.edited_at)}`}> · edited</span>}
          </span>
          {!readOnly && !editing && (
            <span className="ml-auto hidden gap-2 group-hover:flex group-focus-within:flex">
              {mine && (
                <button
                  disabled={pending}
                  className="text-zinc-500 hover:text-zinc-900"
                  onClick={(e) => {
                    e.stopPropagation();
                    const d = decodeMentions(c.body);
                    setDraft(d.text);
                    setPicked(d.picked);
                    setEditing(true);
                  }}
                >
                  Edit
                </button>
              )}
              {canResolve && (
                <button
                  disabled={pending}
                  className="text-zinc-500 hover:text-zinc-900"
                  onClick={(e) => {
                    e.stopPropagation();
                    run(() => setCommentResolved(c.id, !c.resolved));
                  }}
                >
                  {c.resolved ? "Reopen" : "Resolve"}
                </button>
              )}
              {canDelete && (
                <button
                  disabled={pending}
                  className="text-zinc-500 hover:text-rose-600"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm("Delete this comment?")) run(() => deleteComment(c.id));
                  }}
                >
                  Delete
                </button>
              )}
            </span>
          )}
        </div>
        {editing ? (
          <div className="mt-1 space-y-2" onClick={(e) => e.stopPropagation()}>
            <MentionInput value={draft} onChange={setDraft} onPick={(p) => setPicked((x) => [...x, p])} people={people} onSubmit={save} autoFocus />
            <div className="flex items-center gap-2">
              <button onClick={save} disabled={pending || !draft.trim()} className="btn btn-sm">
                {pending ? "Saving…" : "Save"}
              </button>
              <button onClick={() => setEditing(false)} className="btn-ghost btn-sm">
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <RichBody body={c.body} />
        )}
        <Reactions c={c} me={me} byId={byId} readOnly={readOnly} />
        {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
      </div>
    </div>
  );
}

function Reactions({ c, me, byId, readOnly }: { c: Comment; me: Me; byId?: Map<string, Person>; readOnly?: boolean }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  // Shown straight away, then confirmed by the server.
  const [local, setLocal] = useState<Comment["reactions"] | null>(null);
  const reactions = local ?? c.reactions ?? [];
  const groups = new Map<string, string[]>();
  for (const r of reactions) groups.set(r.emoji, [...(groups.get(r.emoji) ?? []), r.user_id]);

  function toggle(emoji: string) {
    setOpen(false);
    const has = reactions.some((r) => r.emoji === emoji && r.user_id === me.id);
    setLocal(has ? reactions.filter((r) => !(r.emoji === emoji && r.user_id === me.id)) : [...reactions, { emoji, user_id: me.id }]);
    start(async () => {
      await toggleReaction(c.id, emoji);
      setLocal(null);
    });
  }

  const nameOf = (id: string) => {
    if (id === me.id) return "You";
    const p = byId?.get(id);
    return p ? p.full_name || p.email.split("@")[0] : "Someone";
  };

  if (!groups.size && readOnly) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {[...groups.entries()].map(([emoji, users]) => {
        const minePick = users.includes(me.id);
        return (
          <button
            key={emoji}
            type="button"
            disabled={readOnly || pending}
            onClick={() => toggle(emoji)}
            title={`${users.map(nameOf).join(", ")} reacted with ${emoji}`}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums transition ${minePick ? "border-brand-200 bg-brand-50 text-brand-800" : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50"}`}
          >
            <span>{emoji}</span>
            <span>{users.length}</span>
          </button>
        );
      })}
      {!readOnly && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label="Add reaction"
            title="Add reaction"
            className={`items-center rounded-full border border-zinc-200 bg-white px-1.5 py-0.5 text-zinc-500 transition hover:bg-zinc-50 hover:text-zinc-900 ${groups.size ? "inline-flex" : "hidden group-hover:inline-flex"} ${open ? "!inline-flex" : ""}`}
          >
            <SmilePlus className="h-3.5 w-3.5" />
          </button>
          {open && (
            <div className="absolute left-0 z-30 mt-1 w-[19rem] rounded-xl border border-zinc-200 bg-white p-2 shadow-pop">
              <div className="flex flex-wrap gap-1">
                {(more ? [...QUICK_EMOJI, ...MORE_EMOJI] : QUICK_EMOJI).map((e) => (
                  <button key={e} type="button" onClick={() => toggle(e)} className="rounded-lg p-1 text-lg transition hover:scale-110 hover:bg-zinc-100" aria-label={`React with ${e}`}>
                    {e}
                  </button>
                ))}
              </div>
              {!more && (
                <button type="button" onClick={() => setMore(true)} className="mt-1 px-1 text-xs font-medium text-zinc-500 hover:text-zinc-900">
                  More emoji
                </button>
              )}
            </div>
          )}
        </div>
      )}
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
  requestChanges,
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
  /** Posting this comment also sends the task back with changes requested (the reviewer's note). */
  requestChanges?: { nonce: number; done: () => void };
}) {
  const [body, setBody] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const requestNonce = requestChanges?.nonce;
  useEffect(() => {
    if (requestNonce) box.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [requestNonce]);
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
      if ("error" in res && res.error) {
        setError(res.error);
        return;
      }
      if (requestChanges) {
        const r = await reviewDecide("task", taskId, "changes_requested", body.trim());
        if ("error" in r && r.error) {
          setError(`Comment posted, but the task wasn't sent back: ${r.error}`);
          return;
        }
        requestChanges.done();
      }
      setBody("");
      setPicked([]);
      setError(null);
      if (compact) setOpen(false);
      onPosted?.();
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
    <div className="space-y-2" ref={box}>
      {requestChanges && <RequestChangesBanner onCancel={requestChanges.done} />}
      <MentionInput
        key={requestChanges ? `request-${requestChanges.nonce}` : "comment"}
        value={body}
        onChange={setBody}
        onPick={(p) => setPicked((x) => [...x, p])}
        people={people}
        onSubmit={submit}
        autoFocus={compact || !!requestChanges}
        placeholder={requestChanges ? "What needs to change?" : placeholder}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={submit} disabled={pending || !body.trim()} className={`btn ${compact ? "btn-sm" : ""} ${requestChanges ? "!bg-rose-600 !ring-rose-700/50 hover:!bg-rose-700" : ""}`}>
          {pending ? "Posting…" : requestChanges ? "Send back with changes" : parentId ? "Reply" : "Comment"}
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
