import { Suspense } from "react";
import { format } from "date-fns";
import { requireTeam, getMyClients, getTeam, getUserId } from "@/lib/auth";
import { fetchTasksInRange } from "@/lib/queries";
import { getTaskOptions } from "@/lib/fields";
import { optionLabels } from "@/lib/field-setup";
import { columnFor, monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { CalendarFilters } from "@/components/calendar-filters";
import { ClientDot } from "@/components/badges";

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const meId = await getUserId();
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const { base, from, to } = monthRange(g("m"));
  const field = columnFor(g("date"));
  const [, tasks, clients, team, options] = await Promise.all([
    requireTeam(),
    fetchTasksInRange(field.column, from, to, {
      client: g("client"), assignee: g("assignee"), platform: g("platform"), campaign: g("campaign"), meId,
    }),
    getMyClients(),
    getTeam(),
    getTaskOptions(),
  ]);
  const clientIds = new Set(g("client") ? [g("client")!] : clients.map((c) => c.id));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Combined calendar</h1>
        <Suspense>
          <CalendarFilters
            clients={clients}
            team={team}
            platforms={optionLabels("platform", options, clientIds)}
            campaigns={optionLabels("campaign", options, clientIds)}
          />
        </Suspense>
      </div>
      <div className="flex flex-wrap gap-3">
        {clients.map((c) => (
          <span key={c.id} className="inline-flex items-center gap-1.5 text-xs text-zinc-600">
            <ClientDot color={c.color} /> {c.name}
          </span>
        ))}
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
            platforms: t.platforms ?? [],
            content_type: t.content_type,
            date: t[field.column]!,
            client: t.client,
          }))}
        />
      </Suspense>
    </div>
  );
}
