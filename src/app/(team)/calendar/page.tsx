import { Suspense } from "react";
import { format } from "date-fns";
import { requireTeam, getMyClients, getTeam, getUserId } from "@/lib/auth";
import { fetchCalendarDays, fetchCalendarTasks } from "@/lib/queries";
import { canMarkDays, canSeeDays, canSeeInternal } from "@/lib/permissions";
import { getTaskOptions } from "@/lib/fields";
import { optionLabels } from "@/lib/field-setup";
import { columnFor, monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { CalendarFilters } from "@/components/calendar-filters";
import { DayKindLegend } from "@/components/calendar-days";
import { ClientDot, ClientMark, INTERNAL_COLOR } from "@/components/badges";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata() {
  return pageMeta("Calendar", "Calendar");
}

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const meId = await getUserId();
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const { base, from, to } = monthRange(g("m"));
  const field = columnFor(g("date"));
  const me = await requireTeam();
  const internal = canSeeInternal(me.role);
  const seeDays = canSeeDays(me.role);
  const [tasks, clients, team, options, days] = await Promise.all([
    fetchCalendarTasks(field.column, from, to, {
      client: g("client"), category: g("category"), assignee: g("assignee"), platform: g("platform"), campaign: g("campaign"), meId, internal,
    }),
    getMyClients(),
    getTeam(),
    getTaskOptions(),
    seeDays ? fetchCalendarDays(from, to) : [],
  ]);
  const clientIds = new Set(g("client") ? [g("client")!] : clients.map((c) => c.id));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Calendar</h1>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {clients.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600">
                <ClientMark client={c} size={c.logo_key ? 16 : 10} /> {c.name}
              </span>
            ))}
            {internal && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700">
                <ClientDot color={INTERNAL_COLOR} /> Internal &amp; ops (by due date)
              </span>
            )}
            {seeDays && <DayKindLegend />}
          </div>
        </div>
        <Suspense>
          <CalendarFilters
            clients={clients}
            team={team}
            platforms={optionLabels("platform", options, clientIds)}
            campaigns={optionLabels("campaign", options, clientIds)}
            showInternal={internal}
            categories={internal && g("client") === "internal" ? options.filter((o) => o.kind === "category").map((o) => o.label) : []}
          />
        </Suspense>
      </div>
      <Suspense>
        <Calendar
          month={format(base, "yyyy-MM")}
          field={field.value}
          linkBase="/tasks/"
          canDrag
          days={days}
          canMarkDays={canMarkDays(me.role)}
          tasks={tasks.map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            platforms: t.platforms ?? [],
            content_type: t.content_type,
            date: t.calDate,
            client: t.client,
            internal: t.internal,
            category: t.category,
          }))}
        />
      </Suspense>
    </div>
  );
}
