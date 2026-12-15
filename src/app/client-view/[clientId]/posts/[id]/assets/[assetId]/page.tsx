import { getMe } from "@/lib/auth";
import { PortalAsset } from "@/components/portal-views";

export default async function ClientViewAsset({
  params,
  searchParams,
}: PageProps<"/client-view/[clientId]/posts/[id]/assets/[assetId]">) {
  const [{ clientId, id, assetId }, { v }, me] = await Promise.all([params, searchParams, getMe()]);
  return (
    <PortalAsset
      taskId={id}
      assetId={assetId}
      version={typeof v === "string" ? v : undefined}
      me={me}
      backHref={`/client-view/${clientId}/posts/${id}`}
      preview={{ clientId }}
    />
  );
}
