import { notFound } from "next/navigation";
import { getMe, getTeam } from "@/lib/auth";
import { loadAsset, loadTask, mergePeople } from "@/lib/task-data";
import { AssetReview } from "@/components/asset-review";

export default async function PortalAssetPage({ params, searchParams }: PageProps<"/portal/posts/[id]/assets/[assetId]">) {
  const me = await getMe();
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
      backHref={`/portal/posts/${id}`}
      isTeam={false}
    />
  );
}
