import { getMe } from "@/lib/auth";
import { PortalPost } from "@/components/portal-views";
import { pageMeta, taskTitle } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/portal/posts/[id]">) {
  const { id } = await params;
  return pageMeta(await taskTitle(id), "Post");
}

export default async function PortalPostPage({ params }: PageProps<"/portal/posts/[id]">) {
  const [{ id }, me] = await Promise.all([params, getMe()]);
  return <PortalPost id={id} me={me} homeHref="/portal" />;
}
