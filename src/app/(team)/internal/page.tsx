import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { CheckCircle2, Columns3, List } from "lucide-react";
import { requireTeam } from "@/lib/auth";
import { getTaskOptions } from "@/lib/fields";
import { canSeeInternal } from "@/lib/permissions";
import { fetchOpsTasks, getOpsPeople, readOpsFilters, type OpsRow } from "@/lib/ops-data";
import { groupOf } from "@/lib/ops";
import { ClientDot, INTERNAL_COLOR } from "@/components/badges";
import { EmptyState } from "@/components/empty-state";
import { OpsToolbar } from "@/components/ops/ops-toolbar";
import { OpsQuickAdd } from "@/components/ops/ops-quick-add";
import { OpsList } from "@/components/ops/ops-list";
import { OpsBoard } from "@/components/ops/ops-board";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata() {
  return pageMeta("Internal & ops", "Internal & ops");
}

/** Internal & ops: the agency's own to-dos (admin, finance, hiring…). Never shown to clients. */
export default async function InternalPage({ searchParams }: PageProps<"/internal">) {
  const sp = await searchParams;
  const me = await requireTeam();
  if (!canSeeInternal(me.role)) redirect("/");
  const view = sp.view === "board" ? "board" : "list";
  const f = readOpsFilters(sp);
  let tasks: OpsRow[] = [];
  let missing = false;
  const [people, options] = await Promise.all([getOpsPeople(), getTaskOptions()]);
  try {
    tasks = await fetchOpsTasks(f, me.id);
  } catch {
    missing = true;
  }
  const categories = options.filter((o) => o.kind === "category").map((o) => o.label);
  const categoryColors = Object.fromEntries(options.filter((o) => o.kind === "category").map((o) => [o.label, o.color]));
  const open = tasks.filter((t) => t.status !== "done");
  const overdue = open.filter((t) => groupOf(t) === "overdue").length;
  const today = open.filter((t) => groupOf(t) === "today").length;

  const viewHref = (v: string) => {
    const next = new URLSearchParams();
    for (const [k, val] of Object.entries(sp)) if (typeof val === "string" && k !== "view") next.set(k, val);
    if (v === "board") next.set("view", "board");
    const qs = next.toString();
    return `/internal${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <ClientDot color={INTERNAL_COLOR} className="!h-4 !w-4" />
        <div>
          <h1 className="page-title">Internal &amp; ops</h1>
          <p className="page-subtitle">
            The agency&rsquo;s own to-dos. Never shown to clients.
            {!missing && (
              <>
                {" "}
                {open.length} open
                {overdue > 0 && <span className="font-medium text-rose-600"> · {overdue} overdue</span>}
                {today > 0 && <span className="font-medium text-amber-700"> · {today} due today</span>}
              </>
            )}
          </p>
        </div>
        <div className="ml-auto seg">
          <Link href={viewHref("list")} data-active={view === "list"} className="seg-item inline-flex items-center gap-1.5">
            <List className="h-4 w-4" /> List
          </Link>
          <Link href={viewHref("board")} data-active={view === "board"} className="seg-item inline-flex items-center gap-1.5">
            <Columns3 className="h-4 w-4" /> Board
          </Link>
        </div>
      </div>

      {missing ? (
        <div className="card">
          <EmptyState icon={CheckCircle2} title="One database update needed">
            Run supabase/migrations/0010_ops_tasks.sql in the Supabase SQL Editor to turn on the new tracker. Your existing internal tasks move across automatically.
          </EmptyState>
        </div>
      ) : (
        <>
          <OpsQuickAdd categories={categories} people={people} meId={me.id} defaults={{ category: f.category }} categoryColors={categoryColors} />
          <Suspense>
            <OpsToolbar categories={categories} people={people} />
          </Suspense>
          {tasks.length === 0 ? (
            <div className="card">
              <EmptyState icon={CheckCircle2} title={f.mine ? "Nothing on your plate" : "No tasks here"}>
                Add one above. Use #Category, @name and !high to file it as you type.
              </EmptyState>
            </div>
          ) : view === "board" ? (
            <OpsBoard tasks={tasks} people={people} categoryColors={categoryColors} />
          ) : (
            <OpsList tasks={tasks} people={people} openDone={f.showDone} categoryColors={categoryColors} />
          )}
        </>
      )}
    </div>
  );
}
