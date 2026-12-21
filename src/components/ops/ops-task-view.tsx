import { notFound } from "next/navigation";
import { getTaskOptions } from "@/lib/fields";
import { fetchOpsTask, getOpsPeople } from "@/lib/ops-data";
import { getReviewerIds } from "@/lib/auth";
import type { Profile } from "@/lib/types";
import { OpsDetail } from "./ops-detail";
import { OpsComments } from "./ops-comments";
import { ReviewSection } from "@/components/review-section";

/** One Internal & ops task: its page, or the pop-up the Review tray opens. */
export async function OpsTaskView({ id, me }: { id: string; me: Profile }) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ task, comments }, people, options, reviewerPool] = await Promise.all([fetchOpsTask(id), getOpsPeople(), getTaskOptions(), getReviewerIds()]);
  if (!task) notFound();
  const categories = options.filter((o) => o.kind === "category").map((o) => o.label);
  const categoryColors = Object.fromEntries(options.filter((o) => o.kind === "category").map((o) => [o.label, o.color]));
  return (
    <OpsDetail
      key={task.id}
      task={task}
      people={people}
      categories={categories}
      categoryColors={categoryColors}
      canDelete={task.created_by === me.id || me.role?.delete_tasks === "any"}
      reviewerPool={reviewerPool}
      top={<ReviewSection kind="ops" task={task} people={people} me={me} />}
    >
      <OpsComments taskId={task.id} comments={comments} people={people} meId={me.id} canDeleteOthers={!!me.role?.delete_comments} />
    </OpsDetail>
  );
}
