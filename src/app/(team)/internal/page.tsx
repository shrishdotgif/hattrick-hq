import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { requireTeam, getTeam, getUserId, getJobRoles } from "@/lib/auth";
import { fetchTasks, fetchTasksInRange, readFilters } from "@/lib/queries";
import { getTaskOptions } from "@/lib/fields";
import { monthRange } from "@/lib/calendar";
import { canSeeInternal } from "@/lib/permissions";
import { Calendar } from "@/components/calendar";
import { CalendarFilters } from "@/components/calendar-filters";
import { TaskFilters } from "@/components/task-filters";
import { TaskTable } from "@/components/task-table";
import { Plus } from "lucide-react";
import { ClientDot, INTERNAL_COLOR } from "@/components/badges";

/** Internal & ops: agency work that belongs to no client. Never shown to clients. */
export default async function InternalPage({ searchParams }: PageProps<"/internal">) {
  const sp = await searchParams;
  const view = sp.view === "calendar" ? "calendar" : "list";
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const category = g("category");
  const [me, meId] = await Promise.all([requireTeam(), getUserId()]);
  if (!canSeeInternal(me.role)) redirect("/");
  const { base, from, to } = monthRange(g("m"));
  const [team, tasks, roles, options] = await Promise.all([
    getTeam(),
    view === "list"
      ? fetchTasks({ ...readFilters(sp), client: "internal" }, meId)
      : fetchTasksInRange("deadline", from, to, { client: "internal", category, assignee: g("assignee"), meId }),
    getJobRoles(),
    getTaskOptions(),
  ]);
  const categories = options.filter((o) => o.kind === "category").map((o) => o.label);
  const tags = options.filter((o) => o.kind === "tag").map((o) => o.label);

  // Category chips keep the other filters and the view.
  const chipHref = (c?: string) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "category") next.set(k, v);
    if (c) next.set("category", c);
    const qs = next.toString();
    return `/internal${qs ? `?${qs}` : ""}`;
  };
  const chip = (label: string, value?: string) => (
    <Link
      key={label}
      href={chipHref(value)}
      className={`rounded-full border px-3 py-1 text-sm font-medium transition ${
        category === value ? "border-brand-200 bg-brand-50 text-brand-800" : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900"
      }`}
    >
      {label}
    </Link>
  );
  const tab = (v: string, label: string) => (
    <Link
      href={`/internal${v === "calendar" ? "?view=calendar" : ""}`}
      data-active={view === v}
      className="seg-item"
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <ClientDot color={INTERNAL_COLOR} className="!h-4 !w-4" />
        <div>
          <h1 className="page-title">Internal &amp; ops</h1>
          <p className="page-subtitle">Company tasks. Never shown to clients.</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="seg">
            {tab("list", "Tasks")}
            {tab("calendar", "Calendar")}
          </div>
          <Link href="/tasks/new?client=internal" className="btn">
            <Plus className="h-4 w-4" /> New task
          </Link>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {chip("All")}
        {categories.map((c) => chip(c, c))}
      </div>
      {view === "list" ? (
        <div className="space-y-4">
          <Suspense>
            <TaskFilters clients={[]} team={team} roles={roles} tags={tags} hide={["client"]} />
          </Suspense>
          <TaskTable tasks={tasks} showClient={false} />
        </div>
      ) : (
        <div className="space-y-3">
          <Suspense>
            <CalendarFilters team={team} />
          </Suspense>
          <Suspense>
            <Calendar
              month={format(base, "yyyy-MM")}
              field="deadline"
              fields={["deadline"]}
              linkBase="/tasks/"
              canDrag
              showClient={false}
              tasks={tasks
                .filter((t) => t.deadline)
                .map((t) => ({
                  id: t.id,
                  title: t.title,
                  status: t.status,
                  priority: t.priority,
                  platforms: [],
                  content_type: null,
                  date: t.deadline!,
                  client: null,
                  internal: true,
                  category: t.category,
                }))}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
}
