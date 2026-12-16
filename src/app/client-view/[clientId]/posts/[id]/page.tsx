import { getMe } from "@/lib/auth";
import { PortalPost } from "@/components/portal-views";

export default async function ClientViewPost({ params }: PageProps<"/client-view/[clientId]/posts/[id]">) {
  const [{ clientId, id }, me] = await Promise.all([params, getMe()]);
  return <PortalPost id={id} me={me} homeHref={`/client-view/${clientId}`} preview={{ clientId }} />;
}
