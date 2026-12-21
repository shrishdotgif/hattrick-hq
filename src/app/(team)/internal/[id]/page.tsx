import { notFound, redirect } from "next/navigation";
import { requireTeam } from "@/lib/auth";
import { getTaskOptions } from "@/lib/fields";
import { canSeeInternal } from "@/lib/permissions";
import { fetchOpsTask, getOpsPeople } from "@/lib/ops-data";
import { OpsDetail } from "@/components/ops/ops-detail";
import { OpsComments } from "@/components/ops/ops-comments";
import { pageMeta, opsTaskTitle } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/internal/[id]">) {
  const { id } = await params;
  return pageMeta(await opsTaskTitle(id), "Internal task");
}

export default async function OpsTaskPage({ params }: PageProps<"/internal/[id]">) {
  const { id } = await params;
  const me = await requireTeam();
  if (!canSeeInternal(me.role)) redirect("/");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ task, comments }, people, options] = await Promise.all([fetchOpsTask(id), getOpsPeople(), getTaskOptions()]);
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
    >
      <OpsComments taskId={task.id} comments={comments} people={people} meId={me.id} canDeleteOthers={!!me.role?.delete_comments} />
    </OpsDetail>
  );
}
