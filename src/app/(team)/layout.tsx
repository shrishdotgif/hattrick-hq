import Link from "next/link";
import { Suspense } from "react";
import { Bell, Briefcase, CalendarDays, CheckSquare, Eye, Home, ListTodo, LogOut, Plus, Settings, Users } from "lucide-react";
import { requireTeam, getMyClients, getUnreadCount, displayName } from "@/lib/auth";
import { canManageAnything, canReview, canSeeInternal } from "@/lib/permissions";
import { countMyReviews } from "@/lib/reviews";
import { NavLink, TabLink } from "@/components/nav-link";
import { Avatar, ClientMark } from "@/components/badges";
import { UnreadBadge } from "@/components/unread-badge";
import { NotificationsLive } from "@/components/notifications-live";
import { Logo, WorkspaceMark } from "@/components/logo";
import { getBranding, type Branding } from "@/lib/branding";
import { signOut } from "@/app/actions/misc";

export default async function TeamLayout({ children, modal }: LayoutProps<"/">) {
  // Fetched side by side instead of one after another.
  const [me, clients, unread, branding] = await Promise.all([requireTeam(), getMyClients(), getUnreadCount(), getBranding()]);
  const isAdmin = canManageAnything(me.role);
  const internal = canSeeInternal(me.role);
  const reviewer = canReview(me.role);
  const reviews = reviewer ? await countMyReviews(me.id, internal) : 0;

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-zinc-200/80 bg-white/70 backdrop-blur md:flex">
        <Link href="/" className="px-4 pb-4 pt-5">
          <Logo branding={branding} sub={branding.tagline} />
        </Link>
        <div className="px-3 pb-3">
          <Link href="/tasks/new" className="btn w-full">
            <Plus className="h-4 w-4" /> New task
          </Link>
        </div>
        <Suspense>
          <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
            <NavLink href="/" exact>
              <Home /> Home
            </NavLink>
            <NavLink href="/tasks?assignee=me">
              <CheckSquare /> My tasks
            </NavLink>
            {reviewer && (
              <NavLink href="/review">
                <Eye /> <span className="flex-1">Review</span>
                {reviews > 0 && (
                  <span className="rounded-full bg-violet-600 px-1.5 py-px text-[11px] font-semibold tabular-nums text-white" aria-label={`${reviews} waiting on your review`}>
                    {reviews}
                  </span>
                )}
              </NavLink>
            )}
            <NavLink href="/tasks">
              <ListTodo /> All tasks
            </NavLink>
            <NavLink href="/calendar">
              <CalendarDays /> Calendar
            </NavLink>
            <NavLink href="/notifications">
              <Bell /> Notifications
              <UnreadBadge initial={unread} />
            </NavLink>
            {isAdmin && (
              <NavLink href="/admin">
                <Users /> Team & clients
              </NavLink>
            )}
            {internal && (
              <>
                <div className="eyebrow px-2.5 pb-1.5 pt-6">Workspace</div>
                <NavLink href="/internal">
                  <Briefcase className="!text-violet-500" />
                  <span className="truncate">Internal &amp; ops</span>
                </NavLink>
              </>
            )}
            <div className="eyebrow px-2.5 pb-1.5 pt-6">Clients</div>
            {clients.length === 0 && <p className="px-2.5 text-xs text-zinc-400">No clients assigned yet.</p>}
            {clients.map((c) => (
              <NavLink key={c.id} href={`/clients/${c.id}`}>
                <span className="grid h-4 w-4 shrink-0 place-items-center">
                  <ClientMark client={c} size={c.logo_key ? 16 : 10} />
                </span>
                <span className="truncate">{c.name}</span>
              </NavLink>
            ))}
          </nav>
        </Suspense>
        <div className="m-3 flex items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-white p-2.5 shadow-xs">
          <Link href="/settings" className="rounded-full" title="Change your picture">
            <Avatar profile={me} size={32} />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{displayName(me)}</div>
            <div className="truncate text-xs text-zinc-500">{me.role?.name ?? me.job_role ?? me.app_role[0].toUpperCase() + me.app_role.slice(1)}</div>
          </div>
          <Link href="/settings" className="icon-btn" title="Settings" aria-label="Settings">
            <Settings className="h-4 w-4" />
          </Link>
          <form action={signOut}>
            <button className="icon-btn" title="Sign out" aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <MobileHeader me={me} isAdmin={isAdmin} internal={internal} branding={branding} />
        <main className="mx-auto max-w-7xl px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-8">{children}</main>
        <MobileTabs unread={unread} />
        {modal}
        <NotificationsLive userId={me.id} prefs={me.notify_prefs ?? null} mutedUntil={me.muted_until ?? null} />
      </div>
    </div>
  );
}

function MobileHeader({
  me,
  isAdmin,
  internal,
  branding,
}: {
  me: Awaited<ReturnType<typeof requireTeam>>;
  isAdmin: boolean;
  internal: boolean;
  branding: Branding;
}) {
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-zinc-200/80 bg-white/85 px-4 py-2.5 backdrop-blur md:hidden">
      <Link href="/" className="flex min-w-0 items-center gap-2 font-semibold tracking-tight">
        <WorkspaceMark branding={branding} size={26} />
        {branding.showName ? <span className="truncate">{branding.name}</span> : <span className="sr-only">{branding.name}</span>}
      </Link>
      <div className="ml-auto flex items-center gap-1">
        {internal && (
          <Link href="/internal" className="icon-btn" aria-label="Internal & ops">
            <Briefcase className="h-[18px] w-[18px]" />
          </Link>
        )}
        {isAdmin && (
          <Link href="/admin" className="icon-btn" aria-label="Team & clients">
            <Users className="h-[18px] w-[18px]" />
          </Link>
        )}
        <Link href="/settings" className="icon-btn" aria-label="Settings">
          <Settings className="h-[18px] w-[18px]" />
        </Link>
        <form action={signOut}>
          <button className="icon-btn" aria-label="Sign out">
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </form>
        <Link href="/settings" className="rounded-full" aria-label="Your picture and settings">
          <Avatar profile={me} size={28} />
        </Link>
      </div>
    </header>
  );
}

function MobileTabs({ unread }: { unread: number }) {
  return (
    <Suspense>
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-zinc-200/80 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <TabLink href="/" exact label="Home">
          <Home />
        </TabLink>
        <TabLink href="/tasks" label="Tasks" alsoActive="/review">
          <ListTodo />
        </TabLink>
        <Link href="/tasks/new" className="flex flex-1 items-center justify-center" aria-label="New task">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-600 text-white shadow-pop">
            <Plus className="h-5 w-5" />
          </span>
        </Link>
        <TabLink href="/calendar" label="Calendar">
          <CalendarDays />
        </TabLink>
        <TabLink href="/notifications" label="Inbox">
          <Bell />
          <UnreadBadge initial={unread} className="count absolute left-1/2 top-1 ml-1 bg-brand-600 text-white" />
        </TabLink>
      </nav>
    </Suspense>
  );
}
