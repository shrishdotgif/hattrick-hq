"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, CornerUpLeft, Eye, Send } from "lucide-react";
import { reviewDecide, sendForReview, type ReviewKind } from "@/app/actions/reviews";
import { startReviewNote } from "./review-request";
import { Avatar } from "./badges";
import { timeAgo } from "@/lib/dates";
import type { Profile } from "@/lib/types";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url">;
type Decision = { reviewer_id: string; decision: "approved" | "changes_requested"; decided_at: string };

const nameOf = (p: Person | undefined) => (p ? p.full_name || p.email.split("@")[0] : "Former member");

/**
 * The Review panel at the top of a task: who reviews it, where each reviewer stands this round,
 * and (for a reviewer) Approve or Request changes. Both act on one click: feedback usually sits
 * on the deliverable already, so a note on the task is offered after sending back, never required.
 */
export function ReviewPanel({
  kind,
  taskId,
  status,
  round,
  sentAt,
  sentBy,
  reviewers,
  decisions,
  lastRound,
  meId,
  canReview,
}: {
  kind: ReviewKind;
  taskId: string;
  status: string;
  round: number;
  sentAt: string | null;
  sentBy: Person | null;
  reviewers: Person[];
  /** Decisions this round. */
  decisions: Decision[];
  /** How the last round ended, if this isn't the first. */
  lastRound: { by: Person | undefined; decision: Decision["decision"]; at: string } | null;
  meId: string;
  canReview: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // This person just sent the task back from here: confirm it and offer a note.
  const [sentBack, setSentBack] = useState(false);
  const reviewStatus = kind === "task" ? "internal_review" : "review";
  const inReview = status === reviewStatus;
  const finished = kind === "task" ? ["internally_approved", "client_review", "approved", "scheduled", "published", "done"].includes(status) : status === "done";
  const byReviewer = new Map(decisions.map((d) => [d.reviewer_id, d]));
  const approvals = reviewers.filter((r) => byReviewer.get(r.id)?.decision === "approved").length;
  const amReviewer = reviewers.some((r) => r.id === meId);
  const mine = byReviewer.get(meId);

  if (!reviewers.length && !inReview) return null;

  const run = (fn: () => Promise<{ error?: string } | { ok: boolean }>, sendsBack = false) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if ("error" in r && r.error) setError(r.error);
      else {
        setSentBack(sendsBack);
        router.refresh();
      }
    });

  return (
    <section className="card overflow-hidden" aria-label="Review">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-zinc-100 bg-violet-50/50 px-4 py-2.5 sm:px-5">
        <Eye className="h-4 w-4 text-violet-600" />
        <h2 className="text-sm font-semibold text-zinc-900">Review</h2>
        {inReview && round > 0 && <span className="chip bg-white text-zinc-600 ring-zinc-300/60">Round {round}</span>}
        <span className="text-xs text-zinc-500">
          {inReview && sentAt
            ? `Sent for review${sentBy ? ` by ${nameOf(sentBy)}` : ""} ${timeAgo(sentAt)}`
            : finished && kind === "task" && status === "internally_approved"
              ? "Internally approved. Ready to send to the client."
              : finished
                ? "Signed off."
                : "Reviewers are asked once the task is sent for review."}
        </span>
        {inReview && reviewers.length > 0 && (
          <span className="ml-auto text-xs font-medium text-violet-700">
            {approvals} of {reviewers.length} approved
          </span>
        )}
      </div>
      <div className="space-y-3 px-4 py-3 sm:px-5">
        {reviewers.length === 0 ? (
          <p className="text-sm text-amber-800">Nobody is set to review this task yet. Add a reviewer in Details.</p>
        ) : (
          <ul className="space-y-2">
            {reviewers.map((r) => {
              const d = inReview ? byReviewer.get(r.id) : undefined;
              return (
                <li key={r.id} className="flex items-center gap-2.5 text-sm">
                  <Avatar profile={r} size={24} />
                  <span className="min-w-0 flex-1 truncate">{r.id === meId ? "You" : nameOf(r)}</span>
                  {inReview &&
                    (d?.decision === "approved" ? (
                      <span className="chip bg-emerald-50 text-emerald-700 ring-emerald-600/20">
                        <Check className="h-3 w-3" /> Approved · {timeAgo(d.decided_at)}
                      </span>
                    ) : d?.decision === "changes_requested" ? (
                      <span className="chip bg-rose-50 text-rose-700 ring-rose-600/20">Changes requested</span>
                    ) : (
                      <span className="chip bg-violet-50 text-violet-700 ring-violet-600/20">Waiting</span>
                    ))}
                </li>
              );
            })}
          </ul>
        )}
        {inReview && (
          <p className="text-xs text-zinc-500">
            {kind === "task"
              ? "Moves to Internally approved when every reviewer approves."
              : "Moves to Done when every reviewer approves."}
            {lastRound &&
              ` Round ${round - 1}: ${lastRound.by ? nameOf(lastRound.by) : "a reviewer"} ${lastRound.decision === "approved" ? "approved" : "requested changes"} ${timeAgo(lastRound.at)}.`}
          </p>
        )}
        {inReview && amReviewer && canReview && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => reviewDecide(kind, taskId, "changes_requested"), true)}
              className="btn-secondary"
            >
              <CornerUpLeft className="h-4 w-4" /> Request changes
            </button>
            {mine?.decision !== "approved" && (
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => reviewDecide(kind, taskId, "approved"))}
                className="btn !bg-emerald-600 !ring-emerald-700/50 hover:!bg-emerald-700"
              >
                <Check className="h-4 w-4" /> {pending ? "Saving…" : "Approve"}
              </button>
            )}
            {mine?.decision === "approved" && <span className="text-xs text-emerald-700">You approved this round.</span>}
          </div>
        )}
        {inReview && amReviewer && !canReview && (
          <p className="text-xs text-zinc-500">Your role can&apos;t review tasks right now.</p>
        )}
        {sentBack && !inReview && !finished && (
          <p role="status" className="text-sm text-zinc-700">
            Sent back with changes requested.{" "}
            <button type="button" onClick={() => startReviewNote(taskId)} className="font-medium text-brand-700 hover:underline">
              Add a note
            </button>{" "}
            <span className="text-zinc-500">(optional)</span>
          </p>
        )}
        {!inReview && !finished && reviewers.length > 0 && (
          <button type="button" disabled={pending} onClick={() => run(() => sendForReview(kind, taskId))} className="btn-secondary">
            <Send className="h-4 w-4" /> {pending ? "Sending…" : "Send for review"}
          </button>
        )}
        {error && <p className="text-xs text-rose-600">{error}</p>}
      </div>
    </section>
  );
}
