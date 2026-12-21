import { getMyClients } from "@/lib/auth";
import { PortalHome } from "@/components/portal-views";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata() {
  const clients = await getMyClients();
  return pageMeta(clients.length === 1 ? `${clients[0].name} calendar` : "Your content", "Your content");
}

export default async function PortalHomePage({ searchParams }: PageProps<"/portal">) {
  const sp = await searchParams;
  const clients = await getMyClients();
  return <PortalHome month={typeof sp.m === "string" ? sp.m : undefined} showClient={clients.length > 1} homeHref="/portal" />;
}
