import Link from "next/link";
import { redirect } from "next/navigation";
import { Bell, CalendarDays, FolderOpen, LogOut, Settings } from "lucide-react";
import { getMe, getMyClients, getUnreadCount, displayName } from "@/lib/auth";
import { signOut } from "@/app/actions/misc";
import { Avatar, ClientAvatar } from "@/components/badges";
import { PortalLink } from "@/components/nav-link";
import { UnreadBadge } from "@/components/unread-badge";
import { NotificationsLive } from "@/components/notifications-live";
import { WorkspaceMark } from "@/components/logo";
import { getBranding } from "@/lib/branding";

export default async function PortalLayout({ children }: LayoutProps<"/portal">) {
  const [me, clients, unread, branding] = await Promise.all([getMe(), getMyClients(), getUnreadCount(), getBranding()]);
  if (me.kind !== "client") redirect("/");
  const single = clients.length === 1 ? clients[0] : null;
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 md:px-8">
          <Link href="/portal" className="flex min-w-0 items-center gap-2.5">
            {single ? (
              <ClientAvatar client={single} size={32} />
            ) : (
              <WorkspaceMark branding={branding} size={32} />
            )}
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[15px] font-semibold tracking-tight">{single ? single.name : "Your content"}</span>
              <span className="block text-[11px] text-zinc-500">with Hattrick</span>
            </span>
          </Link>
          <nav className="ml-auto flex items-center gap-0.5 text-sm">
            <PortalLink href="/portal" label="Calendar" exact>
              <CalendarDays />
            </PortalLink>
            <PortalLink href="/portal/files" label="Files">
              <FolderOpen />
            </PortalLink>
            <Link href="/portal/notifications" className="btn-ghost relative">
              <Bell className="h-4 w-4" /> <span className="hidden sm:inline">Notifications</span>
              <UnreadBadge initial={unread} className="count bg-brand-600 text-white" />
            </Link>
            <Link href="/portal/settings" className="btn-ghost">
              <Settings className="h-4 w-4" /> <span className="hidden sm:inline">Settings</span>
            </Link>
            <span className="mx-2 hidden h-5 w-px bg-zinc-200 sm:block" />
            <span className="hidden items-center gap-2 pr-1 text-sm font-medium text-zinc-700 sm:flex">
              <Avatar profile={me} size={26} /> {displayName(me)}
            </span>
            <form action={signOut}>
              <button className="icon-btn" title="Sign out" aria-label="Sign out">
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </nav>
        </div>
      </header>
      {/* --review-chrome: header + this padding, so the review page fits the window. */}
      <main className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10 [--review-chrome:8.75rem]">{children}</main>
      <NotificationsLive userId={me.id} prefs={me.notify_prefs ?? null} mutedUntil={me.muted_until ?? null} />
    </div>
  );
}
