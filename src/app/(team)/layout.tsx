import Link from "next/link";
import { Suspense } from "react";
import { requireTeam, getMyClients, getUnreadCount, displayName } from "@/lib/auth";
import { canManageAnything, canSeeInternal } from "@/lib/permissions";
import { NavLink } from "@/components/nav-link";
import { UnreadBadge } from "@/components/unread-badge";
import { NotificationsLive } from "@/components/notifications-live";
import { Avatar, ClientDot, INTERNAL_COLOR } from "@/components/badges";
import { signOut } from "@/app/actions/misc";

export default async function TeamLayout({ children, modal }: LayoutProps<"/">) {
  // Fetched side by side instead of one after another.
  const [me, clients, unread] = await Promise.all([requireTeam(), getMyClients(), getUnreadCount()]);

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-zinc-200 bg-white md:flex">
        <div className="px-4 py-4 text-lg font-bold tracking-tight">Hattrick HQ</div>
        <Suspense>
          <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
            <NavLink href="/" exact>Home</NavLink>
            <NavLink href="/tasks?assignee=me">My tasks</NavLink>
            <NavLink href="/tasks">All tasks</NavLink>
            <NavLink href="/calendar">Calendar</NavLink>
            <NavLink href="/notifications">
              Notifications
              <UnreadBadge initial={unread} />
            </NavLink>
            {canManageAnything(me.role) && <NavLink href="/admin">Team & clients</NavLink>}
            {canSeeInternal(me.role) && (
              <>
                <div className="px-2.5 pb-1 pt-5 text-xs font-medium uppercase tracking-wide text-zinc-400">Workspace</div>
                <NavLink href="/internal">
                  <ClientDot color={INTERNAL_COLOR} />
                  <span className="truncate">Internal &amp; ops</span>
                </NavLink>
              </>
            )}
            <div className="px-2.5 pb-1 pt-5 text-xs font-medium uppercase tracking-wide text-zinc-400">Clients</div>
            {clients.length === 0 && <p className="px-2.5 text-xs text-zinc-400">No clients assigned yet.</p>}
            {clients.map((c) => (
              <NavLink key={c.id} href={`/clients/${c.id}`}>
                <ClientDot color={c.color} />
                <span className="truncate">{c.name}</span>
              </NavLink>
            ))}
          </nav>
        </Suspense>
        <div className="flex items-center gap-2 border-t border-zinc-200 p-3">
          <Avatar profile={me} size={28} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{displayName(me)}</div>
            <div className="truncate text-xs text-zinc-500">{me.role?.name ?? me.job_role ?? me.app_role}</div>
          </div>
          <Link href="/settings" className="btn-ghost !px-1.5 text-xs" title="Notification settings">
            Settings
          </Link>
          <form action={signOut}>
            <button className="btn-ghost !px-1.5 text-xs" title="Sign out">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <MobileNav unread={unread} isAdmin={canManageAnything(me.role)} internal={canSeeInternal(me.role)} />
        <main className="mx-auto max-w-7xl p-4 md:p-8">{children}</main>
        {modal}
      </div>
      <NotificationsLive userId={me.id} prefs={me.notify_prefs ?? null} mutedUntil={me.muted_until ?? null} />
    </div>
  );
}

function MobileNav({ unread, isAdmin, internal }: { unread: number; isAdmin: boolean; internal: boolean }) {
  const link = "px-2 py-1 text-sm text-zinc-700";
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-zinc-200 bg-white px-3 py-2 md:hidden">
      <span className="mr-2 font-bold">HQ</span>
      <Link className={link} href="/">Home</Link>
      <Link className={link} href="/tasks?assignee=me">Mine</Link>
      <Link className={link} href="/tasks">Tasks</Link>
      <Link className={link} href="/calendar">Calendar</Link>
      {internal && <Link className={link} href="/internal">Internal</Link>}
      <Link className={link} href="/notifications">Inbox<UnreadBadge initial={unread} variant="text" /></Link>
      {isAdmin && <Link className={link} href="/admin">Admin</Link>}
      <Link className={link} href="/settings">Settings</Link>
    </div>
  );
}
