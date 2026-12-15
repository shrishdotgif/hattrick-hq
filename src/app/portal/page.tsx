import { getMyClients } from "@/lib/auth";
import { PortalHome } from "@/components/portal-views";

export default async function PortalHomePage({ searchParams }: PageProps<"/portal">) {
  const sp = await searchParams;
  const clients = await getMyClients();
  return <PortalHome month={typeof sp.m === "string" ? sp.m : undefined} showClient={clients.length > 1} homeHref="/portal" />;
}
