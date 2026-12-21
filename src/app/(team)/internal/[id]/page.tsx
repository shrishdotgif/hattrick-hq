import { redirect } from "next/navigation";
import { requireTeam } from "@/lib/auth";
import { canSeeInternal } from "@/lib/permissions";
import { OpsTaskView } from "@/components/ops/ops-task-view";
import { pageMeta, opsTaskTitle } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/internal/[id]">) {
  const { id } = await params;
  return pageMeta(await opsTaskTitle(id), "Internal task");
}

export default async function OpsTaskPage({ params }: PageProps<"/internal/[id]">) {
  const { id } = await params;
  const me = await requireTeam();
  if (!canSeeInternal(me.role)) redirect("/");
  return <OpsTaskView id={id} me={me} />;
}
