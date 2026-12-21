import { redirect } from "next/navigation";
import { requireTeam } from "@/lib/auth";
import { canSeeInternal } from "@/lib/permissions";
import { OpsTaskView } from "@/components/ops/ops-task-view";

export default async function OpsTaskPage({ params }: PageProps<"/internal/[id]">) {
  const { id } = await params;
  const me = await requireTeam();
  if (!canSeeInternal(me.role)) redirect("/");
  return <OpsTaskView id={id} me={me} />;
}
