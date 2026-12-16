import Link from "next/link";
import { addDays, format } from "date-fns";
import { requireTeam, getUserId, displayName } from "@/lib/auth";
import { fetchTasks, fetchTasksInRange } from "@/lib/queries";
import { TaskTable } from "@/components/task-table";
import { ClientMark, StatusBadge } from "@/components/badges";
import { fmtDate, isOverdue } from "@/lib/dates";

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

  const overdue = mine.filter((t) => isOverdue(t.deadline, t.status));
  const dueWeek = mine.filter((t) => t.deadline && t.deadline >= today && t.deadline <= weekOut);

  const stats = [
    { label: "My open tasks", value: mine.length, href: "/tasks?assignee=me" },
    { label: "Overdue", value: overdue.length, href: "/tasks?assignee=me&deadline=overdue", alert: overdue.length > 0 },
    { label: "Due in 7 days", value: dueWeek.length, href: "/tasks?assignee=me&deadline=week" },
    { label: "Waiting on clients", value: withClient.length, href: "/tasks?status=client_review" },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="page-title">Hi {displayName(me).split(" ")[0]} 👋</h1>
        <p className="text-sm text-zinc-500">{format(new Date(), "EEEE, d MMMM")}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="card p-4 hover:border-zinc-300">
            <div className={`text-2xl font-semibold ${s.alert ? "text-red-600" : ""}`}>{s.value}</div>
            <div className="text-sm text-zinc-500">{s.label}</div>
          </Link>
        ))}
      </div>
      <div className="grid gap-8 xl:grid-cols-3">
        <section className="xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">My tasks</h2>
            <Link href="/tasks/new" className="btn">+ New task</Link>
          </div>
          <TaskTable tasks={mine.slice(0, 15)} />
        </section>
        <section>
          <h2 className="mb-3 font-semibold">Publishing in the next 7 days</h2>
          <div className="card divide-y divide-zinc-100">
            {publishing.length === 0 && <p className="p-4 text-sm text-zinc-400">Nothing scheduled.</p>}
            {publishing.map((t) => (
              <Link key={t.id} href={`/tasks/${t.id}`} className="flex items-center gap-3 p-3 hover:bg-zinc-50">
                <div className="w-12 shrink-0 text-center">
                  <div className="text-xs text-zinc-500">{fmtDate(t.publish_date, "EEE")}</div>
                  <div className="font-semibold">{fmtDate(t.publish_date, "d")}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{t.title}</div>
                  <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                    {t.client && <ClientMark client={t.client} size={t.client.logo_key ? 14 : 10} />}
                    {t.client?.name} {t.platforms?.length > 0 && `· ${t.platforms.join(" + ")}`}
                  </div>
                </div>
                <StatusBadge status={t.status} />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
