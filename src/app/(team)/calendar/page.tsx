import { Suspense } from "react";
import { format } from "date-fns";
import { requireTeam, getMyClients, getTeam, getUserId } from "@/lib/auth";
import { fetchCalendarTasks } from "@/lib/queries";
import { canSeeInternal } from "@/lib/permissions";
import { getCampaigns, getTaskOptions } from "@/lib/fields";
import { columnFor, monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { CalendarFilters } from "@/components/calendar-filters";
import { ClientDot, INTERNAL_COLOR } from "@/components/badges";

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const meId = await getUserId();
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const { base, from, to } = monthRange(g("m"));
  const field = columnFor(g("date"));
  const me = await requireTeam();
  const internal = canSeeInternal(me.role);
  const [tasks, clients, team, options, campaigns] = await Promise.all([
    fetchCalendarTasks(field.column, from, to, {
      client: g("client"), category: g("category"), assignee: g("assignee"), platform: g("platform"), campaign: g("campaign"), meId, internal,
    }),
    getMyClients(),
    getTeam(),
    getTaskOptions(),
    getCampaigns(),
  ]);
  const clientIds = new Set(clients.map((c) => c.id));
  const campaignNames = [...new Set(campaigns.filter((c) => clientIds.has(c.client_id) && (!g("client") || c.client_id === g("client"))).map((c) => c.campaign))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Combined calendar</h1>
        <Suspense>
          <CalendarFilters
            clients={clients}
            team={team}
            platforms={options.filter((o) => o.kind === "platform").map((o) => o.label)}
            campaigns={campaignNames}
            showInternal={internal}
            categories={internal && g("client") === "internal" ? options.filter((o) => o.kind === "category").map((o) => o.label) : []}
          />
        </Suspense>
      </div>
      <div className="flex flex-wrap gap-3">
        {clients.map((c) => (
          <span key={c.id} className="inline-flex items-center gap-1.5 text-xs text-zinc-600">
            <ClientDot color={c.color} /> {c.name}
          </span>
        ))}
        {internal && (
          <span className="inline-flex items-center gap-1.5 text-xs text-violet-700">
            <ClientDot color={INTERNAL_COLOR} /> Internal &amp; ops (by deadline)
          </span>
        )}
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
