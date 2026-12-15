import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTeam, displayName } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ClientMark } from "@/components/badges";
import { CopyLinkButton } from "@/components/copy-link-button";
import type { Profile } from "@/lib/types";

/**
 * Team-only preview of the client portal for one client: the same pages the client
 * sees, with a banner on top and every button and comment box switched off.
 */
export default async function ClientViewLayout({ children, params }: LayoutProps<"/client-view/[clientId]">) {
  const { clientId } = await params;
  const supabase = await createClient();
  const [, { data: client }, { data: memberRows }] = await Promise.all([
    requireTeam(),
    supabase.from("clients").select("*").eq("id", clientId).maybeSingle(),
    supabase.from("client_members").select("profile:profiles(id,full_name,email,kind)").eq("client_id", clientId),
  ]);
  if (!client) notFound();
  const clientPeople = (memberRows ?? [])
    .map((r) => r.profile as unknown as Pick<Profile, "id" | "full_name" | "email" | "kind"> | null)
    .filter((p): p is Pick<Profile, "id" | "full_name" | "email" | "kind"> => p?.kind === "client");

  return (
    <div className="min-h-screen">
      <div className="border-b border-amber-200 bg-amber-50 text-amber-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
          <span>
            <strong>Client view.</strong> This is what {client.name} sees when they sign in. Buttons and comment boxes are switched off.
          </span>
          <span className="text-xs text-amber-800/80">
            {clientPeople.length
              ? `Client logins: ${clientPeople.map((p) => displayName(p)).join(", ")}`
              : "No client logins yet. Invite one under Team & clients."}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <CopyLinkButton path="/portal" label="Copy client link" title="The client's dashboard and calendar. They sign in with their email." />
            <Link href={`/clients/${clientId}`} className="btn-ghost text-xs">
              ← Back to HQ
            </Link>
          </div>
        </div>
      </div>
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link href={`/client-view/${clientId}`} className="flex items-center gap-2 font-semibold">
            <ClientMark client={client} size={client.logo_key ? 28 : 10} />
            {client.name}
            <span className="font-normal text-zinc-400">× Hattrick</span>
          </Link>
          <nav className="ml-auto flex items-center gap-1 text-sm">
            <Link href={`/client-view/${clientId}`} className="btn-ghost">
              Calendar
            </Link>
            <span className="btn-ghost cursor-default opacity-50">Notifications</span>
            <span className="btn-ghost cursor-default opacity-50">Sign out</span>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 md:p-8">{children}</main>
    </div>
  );
}
