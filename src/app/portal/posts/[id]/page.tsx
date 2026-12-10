import Link from "next/link";
import { notFound } from "next/navigation";
import { getMe, getTeam } from "@/lib/auth";
import { loadTask, mergePeople } from "@/lib/task-data";
import { AssetGrid } from "@/components/asset-grid";
import { CommentThread } from "@/components/comment-thread";
import { StatusBadge } from "@/components/badges";
import { ClientDecision } from "@/components/client-decision";
import { fmtDate } from "@/lib/dates";

export default async function PortalPost({ params }: PageProps<"/portal/posts/[id]">) {
  const me = await getMe();
  const { id } = await params;
  const data = await loadTask(id);
  if (!data) notFound();
  const { task, comments, assets, commentCounts, clientPeople } = data;
  const team = await getTeam(); // RLS limits this to people on this client
  const people = mergePeople(team, clientPeople);
  return (
    <div className="space-y-5">
      <Link href="/portal" className="btn-ghost">
        ← Calendar
      </Link>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{task.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
            <StatusBadge status={task.status} />
            {task.platform && <span>{task.platform}</span>}
            {task.content_type && <span>· {task.content_type}</span>}
            {task.publish_date && <span>· Publishes {fmtDate(task.publish_date, "EEEE d MMMM")}</span>}
          </div>
        </div>
        <ClientDecision taskId={task.id} status={task.status} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Creative</h2>
            <AssetGrid assets={assets} hrefBase={`/portal/posts/${task.id}/assets/`} commentCounts={commentCounts} />
            {assets.length > 0 && <p className="mt-3 text-xs text-zinc-500">Open an image or video to leave feedback on a specific spot or frame.</p>}
          </section>
          <section className="card p-5">
            <h2 className="mb-2 font-semibold">Caption</h2>
            {task.caption ? (
              <p className="whitespace-pre-wrap text-sm text-zinc-800">{task.caption}</p>
            ) : (
              <p className="text-sm text-zinc-400">No caption yet.</p>
            )}
          </section>
        </div>
        <section className="card h-fit p-5">
          <h2 className="mb-3 font-semibold">Comments</h2>
          <CommentThread taskId={task.id} comments={comments} people={people} me={me} canChooseVisibility={false} />
        </section>
      </div>
    </div>
  );
}
