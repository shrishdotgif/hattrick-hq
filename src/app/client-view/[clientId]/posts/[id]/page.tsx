import { getMe } from "@/lib/auth";
import { PortalPost } from "@/components/portal-views";
import { pageMeta, taskTitle } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/client-view/[clientId]/posts/[id]">) {
  const { id } = await params;
  return pageMeta(await taskTitle(id), "Post");
}

export default async function ClientViewPost({ params }: PageProps<"/client-view/[clientId]/posts/[id]">) {
  const [{ clientId, id }, me] = await Promise.all([params, getMe()]);
  return <PortalPost id={id} me={me} homeHref={`/client-view/${clientId}`} preview={{ clientId }} />;
}
