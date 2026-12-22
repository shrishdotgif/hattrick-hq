import { notFound } from "next/navigation";
import { requireTeam } from "@/lib/auth";
import { PortalFilesPage } from "@/components/portal-views";
import { clientName, pageMeta } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/client-view/[clientId]/files">) {
  const name = await clientName((await params).clientId);
  return pageMeta(name ? `Files · Client view · ${name}` : null, "Client view");
}

export default async function ClientViewFiles({ params }: PageProps<"/client-view/[clientId]/files">) {
  const { clientId } = await params;
  const [, name] = await Promise.all([requireTeam(), clientName(clientId)]);
  if (!name) notFound();
  return <PortalFilesPage clients={[{ id: clientId, name }]} meId="" preview />;
}
