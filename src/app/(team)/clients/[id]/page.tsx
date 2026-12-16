import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { CalendarDays, Eye, ListTodo, Plus, SlidersHorizontal } from "lucide-react";
import { requireTeam, getTeam, getUserId, getJobRoles, getMyClients } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchTasks, fetchTasksInRange, readFilters } from "@/lib/queries";
import { getFieldConfig } from "@/lib/fields";
import { resolveSetup } from "@/lib/field-setup";
import { ClientFieldsSetup } from "@/components/client-fields-setup";
import { columnFor, monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { CalendarFilters } from "@/components/calendar-filters";
import { TaskFilters } from "@/components/task-filters";
import { TaskTable } from "@/components/task-table";
import { Avatar } from "@/components/badges";
import type { Profile } from "@/lib/types";

export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const view = sp.view === "list" ? "list" : sp.view === "fields" ? "fields" : "calendar";
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const { base, from, to } = monthRange(g("m"));
  const field = columnFor(g("date"));
  const meId = await getUserId();
  const supabase = await createClient();
  // Fetch the client, its people, the team and the tasks all at once.
  const [me, { data: client }, { data: memberRows }, team, tasks, roles, { options, fields, setups }, clients] = await Promise.all([
    requireTeam(),
    supabase.from("clients").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("client_members")
      .select("profile:profiles(id,full_name,email,avatar_url,kind,job_role)")
      .eq("client_id", id),
    getTeam(),
    view === "fields"
      ? Promise.resolve([])
      : view === "list"
      ? fetchTasks({ ...readFilters(sp), client: id }, meId)
      : fetchTasksInRange(field.column, from, to, {
          client: id, assignee: g("assignee"), platform: g("platform"), campaign: g("campaign"), meId,
        }),
    getJobRoles(),
    getFieldConfig(),
    getMyClients(),
  ]);
  // Filters list only what this client uses.
  const setup = resolveSetup(id, options, fields, setups);
  const labels = (kind: "platform" | "tag" | "campaign") => setup.options(kind).map((o) => o.label);
  const platforms = setup.shows("platforms") ? labels("platform") : [];
  const tags = setup.shows("tags") ? labels("tag") : [];
  const campaigns = setup.shows("campaign") ? labels("campaign") : [];
  if (!client) notFound();
  const members = (memberRows ?? []).map((r) => r.profile as unknown as Profile).filter(Boolean);

  const tab = (v: string, label: string, icon: React.ReactNode) => (
    <Link
      href={`/clients/${id}${v === "calendar" ? "" : `?view=${v}`}`}
      data-active={view === v}
      className="seg-item flex-1 sm:flex-none [&>svg]:h-4 [&>svg]:w-4"
    >
      {icon}
      {label}
    </Link>
  );

  let body: React.ReactNode;
  if (view === "fields") {
    body = (
      <ClientFieldsSetup
        client={{ id: client.id, name: client.name }}
        clients={clients.filter((c) => c.id !== id).map((c) => ({ id: c.id, name: c.name }))}
        options={options.filter((o) => !o.client_id || o.client_id === id)}
        fields={fields.filter((f) => !f.client_id || f.client_id === id)}
        setup={setups.find((s) => s.client_id === id) ?? null}
        canEdit={!!(me.role?.setup_client_fields || me.role?.manage_fields)}
      />
    );
  } else if (view === "list") {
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
    <div className="space-y-6">
      <div className="card overflow-hidden">
        <div className="h-1.5" style={{ background: client.color }} />
        <div className="flex flex-wrap items-center gap-4 p-5">
          <span
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-lg font-semibold text-white shadow-xs"
            style={{ background: client.color }}
          >
            {client.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h1 className="page-title truncate">{client.name}</h1>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="flex -space-x-1.5">
                {members.slice(0, 8).map((m) => (
                  <span key={m.id} title={`${m.full_name || m.email}${m.kind === "client" ? " (client)" : ""}`} className="rounded-full ring-2 ring-white">
                    <Avatar profile={m} size={24} />
                  </span>
                ))}
              </div>
              <span className="text-xs text-zinc-500">
                {members.length} {members.length === 1 ? "person" : "people"}
              </span>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto lg:w-auto">
            <div className="seg flex-1 sm:flex-none">
              {tab("calendar", "Calendar", <CalendarDays />)}
              {tab("list", "Tasks", <ListTodo />)}
              {tab("fields", "Fields", <SlidersHorizontal />)}
            </div>
            <Link href={`/client-view/${id}`} className="btn-secondary" title="See this client's dashboard and calendar as they see it">
              <Eye className="h-4 w-4" /> Client view
            </Link>
            <Link href={`/tasks/new?client=${id}`} className="btn">
              <Plus className="h-4 w-4" /> New task
            </Link>
          </div>
        </div>
      </div>
      {body}
    </div>
  );
}
