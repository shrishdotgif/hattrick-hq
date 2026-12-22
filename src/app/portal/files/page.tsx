import { getMyClients, getUserId } from "@/lib/auth";
import { PortalFilesPage } from "@/components/portal-views";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata() {
  return pageMeta("Files", "Files");
}

export default async function PortalFilesRoute({ searchParams }: PageProps<"/portal/files">) {
  const [sp, clients, meId] = await Promise.all([searchParams, getMyClients(), getUserId()]);
  return <PortalFilesPage clients={clients} selected={typeof sp.client === "string" ? sp.client : undefined} meId={meId} />;
}
