import { getMe } from "@/lib/auth";
import { PortalAsset } from "@/components/portal-views";
import { pageMeta, taskTitle, assetTitle } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/portal/posts/[id]/assets/[assetId]">) {
  const { id, assetId } = await params;
  const [task, asset] = await Promise.all([taskTitle(id), assetTitle(assetId)]);
  return pageMeta(asset && task ? `${asset} · ${task}` : asset ?? task, "Review");
}

export default async function PortalAssetPage({ params, searchParams }: PageProps<"/portal/posts/[id]/assets/[assetId]">) {
  const [{ id, assetId }, { v }, me] = await Promise.all([params, searchParams, getMe()]);
  return (
    <PortalAsset
      taskId={id}
      assetId={assetId}
      version={typeof v === "string" ? v : undefined}
      me={me}
      backHref={`/portal/posts/${id}`}
    />
  );
}
