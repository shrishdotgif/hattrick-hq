import { notFound } from "next/navigation";
import { requireTeam, getTeam } from "@/lib/auth";
import { loadAsset, loadTask, mergePeople } from "@/lib/task-data";
import { AssetReview } from "@/components/asset-review";
import { canReview } from "@/lib/permissions";
import { pageMeta, taskTitle, assetTitle } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/tasks/[id]/assets/[assetId]">) {
  const { id, assetId } = await params;
  const [task, asset] = await Promise.all([taskTitle(id), assetTitle(assetId)]);
  return pageMeta(asset && task ? `${asset} · ${task}` : asset ?? task, "Review");
}

export default async function TeamAssetPage({ params, searchParams }: PageProps<"/tasks/[id]/assets/[assetId]">) {
  const me = await requireTeam();
  const { id, assetId } = await params;
  const { v } = await searchParams;
  const [taskData, assetData, team] = await Promise.all([
    loadTask(id),
    loadAsset(assetId, typeof v === "string" ? v : undefined),
    getTeam(),
  ]);
  if (!taskData || !assetData || assetData.asset.task_id !== id) notFound();
  return (
    <AssetReview
      {...assetData}
      people={mergePeople(team, taskData.clientPeople)}
      me={me}
      taskId={id}
      taskTitle={taskData.task.title}
      backHref={`/tasks/${id}`}
      isTeam
      canUpload={!!me.role?.upload_files}
      canApprove={canReview(me.role)}
    />
  );
}
