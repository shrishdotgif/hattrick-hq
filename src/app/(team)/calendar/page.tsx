import { Suspense } from "react";
import { format } from "date-fns";
import { requireTeam, getMyClients, getTeam } from "@/lib/auth";
import { fetchTasksInRange } from "@/lib/queries";
import { columnFor, monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { CalendarFilters } from "@/components/calendar-filters";
import { ClientDot } from "@/components/badges";

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const me = await requireTeam();
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const { base, from, to } = monthRange(g("m"));
  const field = columnFor(g("date"));
  const [tasks, clients, team] = await Promise.all([
    fetchTasksInRange(field.column, from, to, { client: g("client"), assignee: g("assignee"), meId: me.id }),
    getMyClients(),
    getTeam(),
  ]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Calendar</h1>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {clients.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600">
                <ClientDot color={c.color} /> {c.name}
              </span>
            ))}
          </div>
        </div>
        <Suspense>
          <CalendarFilters clients={clients} team={team} />
        </Suspense>
      </div>
      <Suspense>
        <Calendar
          month={format(base, "yyyy-MM")}
          field={field.value}
          linkBase="/tasks/"
          canDrag
          tasks={tasks.map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            platform: t.platform,
            content_type: t.content_type,
            date: t[field.column]!,
            client: t.client,
          }))}
        />
      </Suspense>
    </div>
  );
}
