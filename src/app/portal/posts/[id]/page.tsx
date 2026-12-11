import Link from "next/link";
import { notFound } from "next/navigation";
import { getMe, getTeam } from "@/lib/auth";
import { loadTask, mergePeople } from "@/lib/task-data";
import { AssetGrid } from "@/components/asset-grid";
import { CommentThread } from "@/components/comment-thread";
import { StatusBadge } from "@/components/badges";
import { ClientDecision } from "@/components/client-decision";
import { fmtDate } from "@/lib/dates";
import { ArrowLeft, CalendarClock, Images, MessageSquare, Type } from "lucide-react";

export default async function PortalPost({ params }: PageProps<"/portal/posts/[id]">) {
  const me = await getMe();
  const { id } = await params;
  const data = await loadTask(id);
  if (!data) notFound();
  const { task, comments, assets, commentCounts, clientPeople } = data;
  const team = await getTeam(); // RLS limits this to people on this client
  const people = mergePeople(team, clientPeople);
  return (
    <div className="space-y-6">
      <Link href="/portal" className="btn-ghost -ml-2.5 text-zinc-500">
        <ArrowLeft className="h-4 w-4" /> Calendar
      </Link>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="page-title sm:text-[28px]">{task.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-zinc-500">
            <StatusBadge status={task.status} />
            {(task.platform || task.content_type) && <span>{[task.platform, task.content_type].filter(Boolean).join(" · ")}</span>}
            {task.publish_date && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="h-4 w-4 text-zinc-400" /> Publishes {fmtDate(task.publish_date, "EEEE d MMMM")}
              </span>
            )}
          </div>
        </div>
        <ClientDecision taskId={task.id} status={task.status} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Images /> Creative
              </h2>
            </div>
            <div className="p-5">
              <AssetGrid assets={assets} hrefBase={`/portal/posts/${task.id}/assets/`} commentCounts={commentCounts} />
              {assets.length > 0 && <p className="mt-3 text-xs text-zinc-500">Open an image or video to leave feedback on a specific spot or frame.</p>}
            </div>
          </section>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Type /> Caption
              </h2>
            </div>
            <div className="px-5 py-4">
              {task.caption ? (
                <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-zinc-800">{task.caption}</p>
              ) : (
                <p className="text-sm text-zinc-400">No caption yet.</p>
              )}
            </div>
          </section>
        </div>
        <section className="card h-fit lg:sticky lg:top-20">
          <div className="card-header">
            <h2 className="card-title">
              <MessageSquare /> Comments
            </h2>
          </div>
          <div className="p-5">
            <CommentThread taskId={task.id} comments={comments} people={people} me={me} canChooseVisibility={false} />
          </div>
        </section>
      </div>
    </div>
  );
}
