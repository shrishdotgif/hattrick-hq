import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTeam, displayName } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ArrowLeft, Bell, CalendarDays, Eye, FolderOpen, LogOut } from "lucide-react";
import { ClientAvatar } from "@/components/badges";
import { PortalLink } from "@/components/nav-link";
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
      <div className="border-b border-amber-200/80 bg-amber-50 text-amber-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm md:px-8">
          <Eye className="h-4 w-4 shrink-0 text-amber-600" />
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
              <ArrowLeft className="h-3.5 w-3.5" /> Back to HQ
            </Link>
          </div>
        </div>
      </div>
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 md:px-8">
          <Link href={`/client-view/${clientId}`} className="flex min-w-0 items-center gap-2.5">
            <ClientAvatar client={client} size={32} />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[15px] font-semibold tracking-tight">{client.name}</span>
              <span className="block text-[11px] text-zinc-500">with Hattrick</span>
            </span>
          </Link>
          <nav className="ml-auto flex items-center gap-0.5 text-sm">
            <PortalLink href={`/client-view/${clientId}`} label="Calendar" exact>
              <CalendarDays />
            </PortalLink>
            <PortalLink href={`/client-view/${clientId}/files`} label="Files">
              <FolderOpen />
            </PortalLink>
            <span className="btn-ghost cursor-default opacity-50">
              <Bell className="h-4 w-4" /> <span className="hidden sm:inline">Notifications</span>
            </span>
            <span className="icon-btn cursor-default opacity-50">
              <LogOut className="h-4 w-4" />
            </span>
          </nav>
        </div>
      </header>
      {/* --review-chrome: banner + header + this padding, so the review page fits the window. */}
      <main className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10 [--review-chrome:13.25rem]">{children}</main>
    </div>
  );
}
