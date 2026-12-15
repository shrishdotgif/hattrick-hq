import { getMe } from "@/lib/auth";
import { PortalPost } from "@/components/portal-views";

export default async function PortalPostPage({ params }: PageProps<"/portal/posts/[id]">) {
  const [{ id }, me] = await Promise.all([params, getMe()]);
  return <PortalPost id={id} me={me} homeHref="/portal" />;
}
