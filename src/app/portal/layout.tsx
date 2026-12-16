import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe, getMyClients, getUnreadCount, displayName } from "@/lib/auth";
import { signOut } from "@/app/actions/misc";
import { ClientDot } from "@/components/badges";
import { UnreadBadge } from "@/components/unread-badge";
import { NotificationsLive } from "@/components/notifications-live";

export default async function PortalLayout({ children }: LayoutProps<"/portal">) {
  const [me, clients, unread] = await Promise.all([getMe(), getMyClients(), getUnreadCount()]);
  if (me.kind !== "client") redirect("/");
  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link href="/portal" className="flex items-center gap-2 font-semibold">
            {clients.length === 1 && <ClientDot color={clients[0].color} />}
            {clients.length === 1 ? clients[0].name : "Your content"}
            <span className="font-normal text-zinc-400">× Hattrick</span>
          </Link>
          <nav className="ml-auto flex items-center gap-1 text-sm">
            <Link href="/portal" className="btn-ghost">
              Calendar
            </Link>
            <Link href="/portal/notifications" className="btn-ghost">
              Notifications<UnreadBadge initial={unread} />
            </Link>
            <Link href="/portal/settings" className="btn-ghost">
              Settings
            </Link>
            <span className="hidden px-2 text-zinc-500 sm:inline">{displayName(me)}</span>
            <form action={signOut}>
              <button className="btn-ghost">Sign out</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 md:p-8">{children}</main>
      <NotificationsLive userId={me.id} prefs={me.notify_prefs ?? null} mutedUntil={me.muted_until ?? null} />
    </div>
  );
}
