"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { MessageSquare, Trash2 } from "lucide-react";
import { addOpsComment, deleteOpsComment } from "@/app/actions/ops";
import { timeAgo } from "@/lib/dates";
import type { OpsComment } from "@/lib/ops";
import type { Profile } from "@/lib/types";
import { Avatar } from "@/components/badges";
import { MentionInput, encodeMentions } from "@/components/mention-input";
import { RichBody } from "@/components/rich-body";
import { RequestChangesBanner, useRequestChanges } from "@/components/review-request";
import { reviewDecide } from "@/app/actions/reviews";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role" | "kind">;

export function OpsComments({
  taskId,
  comments,
  people,
  meId,
  canDeleteOthers,
}: {
  taskId: string;
  comments: OpsComment[];
  people: Person[];
  meId: string;
  canDeleteOthers: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const byId = new Map(people.map((p) => [p.id, p]));
  // "Request changes" from the Review panel: this comment sends the task back.
  const request = useRequestChanges(taskId);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (request.nonce) box.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [request.nonce]);

  function send() {
    if (!text.trim()) return;
    setError(null);
    start(async () => {
      const res = await addOpsComment(taskId, encodeMentions(text, picked));
      if ("error" in res) {
        setError(res.error);
        return;
      }
      if (request.active) {
        const r = await reviewDecide("ops", taskId, "changes_requested", text.trim());
        if ("error" in r && r.error) {
          setError(`Comment posted, but the task wasn't sent back: ${r.error}`);
          router.refresh();
          return;
        }
        request.cancel();
      }
      setText("");
      setPicked([]);
      router.refresh();
    });
  }

  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-zinc-400" />
        <h2 className="section-title">Comments</h2>
        {comments.length > 0 && <span className="text-xs text-zinc-500">{comments.length}</span>}
      </div>
      {comments.length > 0 && (
        <ul className="mb-4 space-y-4">
          {comments.map((c) => {
            const a = c.author_id ? byId.get(c.author_id) : undefined;
            return (
              <li key={c.id} className="group flex gap-3">
                <Avatar profile={a ?? null} size={28} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-zinc-900">{a ? a.full_name || a.email : "Former member"}</span>
                    <span className="text-zinc-400">{timeAgo(c.created_at)}</span>
                    {(c.author_id === meId || canDeleteOthers) && (
                      <button
                        type="button"
                        onClick={() =>
                          start(async () => {
                            const res = await deleteOpsComment(c.id);
                            if ("error" in res) setError(res.error);
                            else router.refresh();
                          })
                        }
                        className="ml-auto text-zinc-300 opacity-0 transition hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"
                        aria-label="Delete comment"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="mt-0.5">
                    <RichBody body={c.body} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div ref={box}>
        {request.active && <RequestChangesBanner onCancel={request.cancel} />}
        <MentionInput
          key={request.active ? `request-${request.nonce}` : "comment"}
          value={text}
          onChange={setText}
          onPick={(p) => setPicked((x) => [...x, p])}
          people={people.filter((p) => p.id !== meId)}
          onSubmit={send}
          autoFocus={request.active}
          placeholder={request.active ? "What needs to change?" : "Write an update… use @ to mention someone"}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-rose-600">{error}</span>
        <button
          type="button"
          onClick={send}
          disabled={pending || !text.trim()}
          className={`btn btn-sm ${request.active ? "!bg-rose-600 !ring-rose-700/50 hover:!bg-rose-700" : ""}`}
        >
          {request.active ? "Send back with changes" : "Comment"}
        </button>
      </div>
    </div>
  );
}
