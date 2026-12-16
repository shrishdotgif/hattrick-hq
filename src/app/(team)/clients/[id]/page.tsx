import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { requireTeam, getTeam, getUserId, getJobRoles } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchTasks, fetchTasksInRange, readFilters } from "@/lib/queries";
import { getCampaigns, getTaskOptions } from "@/lib/fields";
import { columnFor, monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { CalendarFilters } from "@/components/calendar-filters";
import { TaskFilters } from "@/components/task-filters";
import { TaskTable } from "@/components/task-table";
import { Avatar, ClientDot } from "@/components/badges";
import type { Profile } from "@/lib/types";

export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const view = sp.view === "list" ? "list" : "calendar";
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const { base, from, to } = monthRange(g("m"));
  const field = columnFor(g("date"));
  const meId = await getUserId();
  const supabase = await createClient();
  // Fetch the client, its people, the team and the tasks all at once.
  const [, { data: client }, { data: memberRows }, team, tasks, roles, options, allCampaigns] = await Promise.all([
    requireTeam(),
    supabase.from("clients").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("client_members")
      .select("profile:profiles(id,full_name,email,avatar_url,kind,job_role)")
      .eq("client_id", id),
    getTeam(),
    view === "list"
      ? fetchTasks({ ...readFilters(sp), client: id }, meId)
      : fetchTasksInRange(field.column, from, to, {
          client: id, assignee: g("assignee"), platform: g("platform"), campaign: g("campaign"), meId,
        }),
    getJobRoles(),
    getTaskOptions(),
    getCampaigns(),
  ]);
  const platforms = options.filter((o) => o.kind === "platform").map((o) => o.label);
  const tags = options.filter((o) => o.kind === "tag").map((o) => o.label);
  const campaigns = allCampaigns.filter((c) => c.client_id === id).map((c) => c.campaign);
  if (!client) notFound();
  const members = (memberRows ?? []).map((r) => r.profile as unknown as Profile).filter(Boolean);

  const tab = (v: string, label: string) => (
    <Link
      href={`/clients/${id}${v === "list" ? "?view=list" : ""}`}
      className={`rounded-md px-3 py-1 text-sm font-medium ${view === v ? "bg-white shadow-sm" : "text-zinc-500"}`}
    >
      {label}
    </Link>
  );

  let body: React.ReactNode;
  if (view === "list") {
    body = (
      <div className="space-y-4">
        <Suspense>
          <TaskFilters clients={[]} team={team} roles={roles} platforms={platforms} tags={tags} campaigns={campaigns} hide={["client"]} />
        </Suspense>
        <TaskTable tasks={tasks} showClient={false} />
      </div>
    );
  } else {
    body = (
      <div className="space-y-3">
        <Suspense>
          <CalendarFilters team={team} platforms={platforms} campaigns={campaigns} />
        </Suspense>
        <Suspense>
          <Calendar
            month={format(base, "yyyy-MM")}
            field={field.value}
            linkBase="/tasks/"
            canDrag
            showClient={false}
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <ClientDot color={client.color} className="!h-4 !w-4" />
        <h1 className="page-title">{client.name}</h1>
        <div className="flex -space-x-1.5">
          {members.map((m) => (
            <span key={m.id} title={`${m.full_name || m.email}${m.kind === "client" ? " (client)" : ""}`} className="rounded-full ring-2 ring-white">
              <Avatar profile={m} size={26} />
            </span>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex gap-1 rounded-lg bg-zinc-100 p-1">
            {tab("calendar", "Calendar")}
            {tab("list", "Tasks")}
          </div>
          <Link href={`/client-view/${id}`} className="btn-secondary" title="See this client's dashboard and calendar as they see it">
            👁 Client view
          </Link>
          <Link href={`/tasks/new?client=${id}`} className="btn">
            + New task
          </Link>
        </div>
      </div>
      {body}
    </div>
  );
}
