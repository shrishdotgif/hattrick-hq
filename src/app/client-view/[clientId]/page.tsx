import { PortalHome } from "@/components/portal-views";
import { pageMeta, clientName } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/client-view/[clientId]">) {
  const { clientId } = await params;
  const name = await clientName(clientId);
  return pageMeta(name ? `Client view · ${name}` : null, "Client view");
}

export default async function ClientViewHome({ params, searchParams }: PageProps<"/client-view/[clientId]">) {
  const [{ clientId }, sp] = await Promise.all([params, searchParams]);
  return (
    <PortalHome
      month={typeof sp.m === "string" ? sp.m : undefined}
      clientId={clientId}
      showClient={false}
      homeHref={`/client-view/${clientId}`}
    />
  );
}
