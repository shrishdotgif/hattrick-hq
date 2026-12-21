import Link from "next/link";
import { addDays, format } from "date-fns";
import { AlertTriangle, ArrowRight, CalendarClock, CheckSquare, Clock, Eye, Hourglass, Megaphone, Plus } from "lucide-react";
import { requireTeam, getUserId, displayName } from "@/lib/auth";
import { fetchTasks, fetchTasksInRange } from "@/lib/queries";
import { TaskTable } from "@/components/task-table";
import { ClientMark, StatusBadge } from "@/components/badges";
import { EmptyState } from "@/components/empty-state";
import { fmtDate, isOverdue } from "@/lib/dates";
import { canReview, canSeeInternal } from "@/lib/permissions";
import { countMyReviews } from "@/lib/reviews";
import { fetchMyOpsTasks } from "@/lib/ops-data";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata() {
  return pageMeta("Home", "Home");
}

export default async function Home() {
  const today = format(new Date(), "yyyy-MM-dd");
  const weekOut = format(addDays(new Date(), 7), "yyyy-MM-dd");
  const meId = await getUserId();
  // All four lookups run side by side instead of one after another.
  const [me, mine, publishing, withClient] = await Promise.all([
    requireTeam(),
    fetchTasks({ assignee: "me" }, meId),
    fetchTasksInRange("publish_date", today, weekOut, {}),
    fetchTasks({ status: "client_review" }, meId),
  ]);

  // Internal & ops tasks I own or help on, for people whose role can see the tracker.
  // Tasks I only review are counted in their own tile (the Review tray).
  const [myOps, reviews] = await Promise.all([
    canSeeInternal(me.role) ? fetchMyOpsTasks(me.id) : [],
    canReview(me.role) ? countMyReviews(me.id, canSeeInternal(me.role)) : null,
  ]);
  const dues = [...mine.map((t) => ({ d: t.deadline, s: t.status })), ...myOps.map((o) => ({ d: o.due_date, s: o.status }))];
  const openCount = dues.length;
  const overdue = dues.filter((x) => isOverdue(x.d, x.s));
  const dueWeek = dues.filter((x) => x.d && x.d >= today && x.d <= weekOut);

  const stats = [
    { label: "My open tasks", value: openCount, href: "/tasks?assignee=me", icon: CheckSquare, tone: "bg-brand-50 text-brand-600" },
    {
      label: "Overdue",
      value: overdue.length,
      href: "/tasks?assignee=me&deadline=overdue",
      icon: AlertTriangle,
      tone: overdue.length ? "bg-rose-50 text-rose-600" : "bg-zinc-100 text-zinc-500",
      alert: overdue.length > 0,
    },
    { label: "Due in 7 days", value: dueWeek.length, href: "/tasks?assignee=me&deadline=week", icon: Clock, tone: "bg-sky-50 text-sky-600" },
    ...(reviews === null
      ? []
      : [{ label: "Waiting on your review", value: reviews, href: "/review", icon: Eye, tone: reviews ? "bg-violet-50 text-violet-600" : "bg-zinc-100 text-zinc-500" }]),
    { label: "Waiting on clients", value: withClient.length, href: "/tasks?status=client_review", icon: Hourglass, tone: "bg-amber-50 text-amber-600" },
  ];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm font-medium text-zinc-500">{format(new Date(), "EEEE, d MMMM")}</p>
        <h1 className="page-title mt-0.5">
          Welcome back, {displayName(me).split(" ")[0]}
        </h1>
      </div>

      <div className={`grid grid-cols-2 gap-3 lg:gap-4 ${stats.length > 4 ? "sm:grid-cols-3 lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="card group p-4 transition hover:-translate-y-0.5 hover:shadow-pop sm:p-5">
            <div className="flex items-start justify-between">
              <span className={`grid h-9 w-9 place-items-center rounded-lg ${s.tone}`}>
                <s.icon className="h-[18px] w-[18px]" strokeWidth={2} />
              </span>
              <ArrowRight className="h-4 w-4 -translate-x-1 text-zinc-300 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
            </div>
            <div className={`mt-4 text-3xl font-semibold tracking-tight tabular-nums ${s.alert ? "text-rose-600" : "text-zinc-950"}`}>{s.value}</div>
            <div className="mt-0.5 text-sm text-zinc-500">{s.label}</div>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <section className="min-w-0 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="section-title">My tasks</h2>
            {openCount > 0 && (
              <Link href="/tasks?assignee=me" className="btn-ghost -mr-2 text-brand-600 hover:text-brand-700">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
          <TaskTable
            tasks={mine}
            ops={myOps}
            limit={15}
            compact
            empty={
              <EmptyState icon={CheckSquare} title="You're all clear" action={<Link href="/tasks/new" className="btn-secondary"><Plus className="h-4 w-4" /> New task</Link>}>
                Nothing is assigned to you right now.
              </EmptyState>
            }
          />
        </section>
        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="section-title">Publishing this week</h2>
            <Link href="/calendar" className="btn-ghost -mr-2 text-brand-600 hover:text-brand-700">
              Calendar <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="card overflow-hidden">
            {publishing.length === 0 && (
              <EmptyState icon={Megaphone} title="Nothing scheduled" compact>
                No posts are set to publish in the next 7 days.
              </EmptyState>
            )}
            <ul className="divide-y divide-zinc-100">
              {publishing.map((t) => (
                <li key={t.id}>
                  <Link href={`/tasks/${t.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-zinc-50">
                    <div className="grid w-11 shrink-0 place-items-center rounded-lg border border-zinc-200/80 bg-zinc-50 py-1 text-center">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">{fmtDate(t.publish_date, "EEE")}</div>
                      <div className="text-base font-semibold leading-tight tabular-nums">{fmtDate(t.publish_date, "d")}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-zinc-900">{t.title}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500">
                        {t.client && <ClientMark client={t.client} size={t.client.logo_key ? 14 : 8} />}
                        <span className="truncate">
                          {t.client?.name} {t.platforms?.length > 0 && `· ${t.platforms.join(" + ")}`}
                        </span>
                      </div>
                    </div>
                    <StatusBadge status={t.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {withClient.length > 0 && (
            <Link
              href="/tasks?status=client_review"
              className="mt-3 flex items-center gap-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-sm text-amber-900 transition hover:bg-amber-50"
            >
              <CalendarClock className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="flex-1">
                <span className="font-semibold">{withClient.length}</span> {withClient.length === 1 ? "post is" : "posts are"} waiting on client approval
              </span>
              <ArrowRight className="h-4 w-4 text-amber-500" />
            </Link>
          )}
        </section>
      </div>
    </div>
  );
}
