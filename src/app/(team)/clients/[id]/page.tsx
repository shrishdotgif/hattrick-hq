import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { CalendarDays, ListTodo, Plus } from "lucide-react";
import { requireTeam, getTeam } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchTasks, fetchTasksInRange, readFilters } from "@/lib/queries";
import { columnFor, monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { CalendarFilters } from "@/components/calendar-filters";
import { TaskFilters } from "@/components/task-filters";
import { TaskTable } from "@/components/task-table";
import { Avatar } from "@/components/badges";
import type { Profile } from "@/lib/types";

export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  const me = await requireTeam();
  const { id } = await params;
  const sp = await searchParams;
  const view = sp.view === "list" ? "list" : "calendar";
  const supabase = await createClient();
  const { data: client } = await supabase.from("clients").select("*").eq("id", id).single();
  if (!client) notFound();
  const { data: memberRows } = await supabase
    .from("client_members")
    .select("profile:profiles(id,full_name,email,avatar_url,kind,job_role)")
    .eq("client_id", id);
  const members = (memberRows ?? []).map((r) => r.profile as unknown as Profile).filter(Boolean);
  const team = await getTeam();

  const tab = (v: string, label: string, icon: React.ReactNode) => (
    <Link href={`/clients/${id}${v === "list" ? "?view=list" : ""}`} data-active={view === v} className="seg-item flex-1 sm:flex-none [&>svg]:h-4 [&>svg]:w-4">
      {icon}
      {label}
    </Link>
  );

  let body: React.ReactNode;
  if (view === "list") {
    const f = { ...readFilters(sp), client: id };
    const tasks = await fetchTasks(f, me.id);
    body = (
      <div className="space-y-4">
        <Suspense>
          <TaskFilters clients={[]} team={team} hide={["client"]} />
        </Suspense>
        <TaskTable tasks={tasks} showClient={false} />
      </div>
    );
  } else {
    const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
    const { base, from, to } = monthRange(g("m"));
    const field = columnFor(g("date"));
    const tasks = await fetchTasksInRange(field.column, from, to, { client: id, assignee: g("assignee"), meId: me.id });
    body = (
      <div className="space-y-3">
        <Suspense>
          <CalendarFilters team={team} />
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
          <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
            <div className="seg flex-1 sm:flex-none">
              {tab("calendar", "Calendar", <CalendarDays />)}
              {tab("list", "Tasks", <ListTodo />)}
            </div>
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
