import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Eye, Plus } from "lucide-react";
import { requireTeam, getMyClients, getTeam, getUserId, getJobRoles } from "@/lib/auth";
import { fetchTasks, readFilters } from "@/lib/queries";
import { TaskFilters } from "@/components/task-filters";
import { getTaskOptions } from "@/lib/fields";
import { optionLabels } from "@/lib/field-setup";
import { TaskTable } from "@/components/task-table";
import { canReview, canSeeInternal } from "@/lib/permissions";
import { countMyReviews } from "@/lib/reviews";
import { TasksSwitcher } from "@/components/tasks-switcher";
import { fetchMyOpsTasks } from "@/lib/ops-data";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata({ searchParams }: PageProps<"/tasks">) {
  const { assignee } = await searchParams;
  return pageMeta(assignee === "me" ? "My tasks" : "All tasks", "Tasks");
}

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const f = readFilters(await searchParams);
  const meId = await getUserId();
  const [me, tasks, clients, team, roles, options] = await Promise.all([
    requireTeam(),
    fetchTasks(f, meId),
    getMyClients(),
    getTeam(),
    getJobRoles(),
    getTaskOptions(),
  ]);
  // My tasks also lists my Internal & ops tracker tasks (when my role can see them).
  const ops = f.assignee === "me" && canSeeInternal(me.role) ? await fetchMyOpsTasks(meId, f) : [];
  const total = tasks.length + ops.length;
  const reviewer = canReview(me.role);
  const reviews = reviewer ? await countMyReviews(meId, canSeeInternal(me.role)) : 0;
  const reviewView = f.assignee === "review-me" || f.assignee === "review-none";
  // Filter choices from every client shown (or the one picked).
  const clientIds = new Set(f.client ? [f.client] : clients.map((c) => c.id));
  return (
    <div className="space-y-5">
      <Suspense>
        <TasksSwitcher reviews={reviews} canReview={reviewer} />
      </Suspense>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="page-title">
            {f.assignee === "me" ? "My tasks" : f.assignee === "review-me" ? "Assigned to me for review" : f.assignee === "review-none" ? "Needs a reviewer" : "All tasks"}
          </h1>
          <p className="page-subtitle">
            {total} {total === 1 ? "task" : "tasks"}
          </p>
        </div>
        <Link href={`/tasks/new${f.client ? `?client=${f.client}` : ""}`} className="btn">
          <Plus className="h-4 w-4" /> New task
        </Link>
      </div>
      {f.assignee === "me" && reviews > 0 && (
        <Link
          href="/review"
          className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50/70 px-4 py-2.5 text-sm transition hover:bg-violet-50"
        >
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-violet-600 text-white">
            <Eye className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1 text-violet-900">
            <b className="font-semibold">
              {reviews} {reviews === 1 ? "task is" : "tasks are"} waiting on your review.
            </b>{" "}
            <span className="max-sm:hidden">They live in your Review tray, not in this list.</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-violet-700">
            Open Review <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      )}
      {reviewView && (
        <p className="text-sm text-zinc-500">
          {f.assignee === "review-me" ? "Tasks in Internal review where you're a reviewer. " : "Tasks in Internal review with nobody to review them. "}
          <Link href="/review" className="font-medium text-brand-700 hover:underline">
            Open the Review tray
          </Link>
        </p>
      )}
      <Suspense>
        <TaskFilters
          clients={clients}
          team={team}
          roles={roles}
          platforms={optionLabels("platform", options, clientIds)}
          tags={optionLabels("tag", options, clientIds)}
          campaigns={optionLabels("campaign", options, clientIds)}
        />
      </Suspense>
      <TaskTable tasks={tasks} ops={ops} mergeByDue={!f.sort || f.sort === "deadline"} />
    </div>
  );
}
