import { fetchTaskReviews } from "@/lib/reviews";
import { canReview } from "@/lib/permissions";
import type { Profile } from "@/lib/types";
import { ReviewPanel } from "./review-panel";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url">;

/** Loads this round's decisions and shows the Review panel (nothing if the task has no reviewers). */
export async function ReviewSection({
  kind,
  task,
  people,
  me,
}: {
  kind: "task" | "ops";
  task: { id: string; status: string; reviewer_ids: string[]; review_round?: number; review_sent_at?: string | null; review_sent_by?: string | null };
  people: Person[];
  me: Pick<Profile, "id" | "role">;
}) {
  const round = task.review_round ?? 0;
  const reviewers = (task.reviewer_ids ?? []).map((id) => people.find((p) => p.id === id)).filter((p): p is Person => !!p);
  const reviewStatus = kind === "task" ? "internal_review" : "review";
  if (!reviewers.length && task.status !== reviewStatus) return null;
  const { current, history } = await fetchTaskReviews(kind, task.id, round);
  const last = history.find((d) => d.round === round - 1);
  return (
    <ReviewPanel
      kind={kind}
      taskId={task.id}
      status={task.status}
      round={round}
      sentAt={task.review_sent_at ?? null}
      sentBy={people.find((p) => p.id === task.review_sent_by) ?? null}
      reviewers={reviewers}
      decisions={current}
      lastRound={last ? { by: people.find((p) => p.id === last.reviewer_id), decision: last.decision, at: last.decided_at } : null}
      meId={me.id}
      canReview={canReview(me.role)}
    />
  );
}
