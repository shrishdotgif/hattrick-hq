import { PortalHome } from "@/components/portal-views";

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
