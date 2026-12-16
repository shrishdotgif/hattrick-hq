import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { getTeam, getUserId } from "@/lib/auth";
import { fetchTasks, fetchTasksInRange } from "@/lib/queries";
import { loadAsset, loadTask, mergePeople } from "@/lib/task-data";
import { monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { AssetGrid } from "@/components/asset-grid";
import { AssetReview } from "@/components/asset-review";
import { CommentThread } from "@/components/comment-thread";
import { StatusBadge } from "@/components/badges";
import { ClientDecision } from "@/components/client-decision";
import { CopyLinkButton } from "@/components/copy-link-button";
import { fmtDate } from "@/lib/dates";
import type { Comment, Profile } from "@/lib/types";

/*
 * What a client sees in the portal. The real portal relies on the database (RLS) to
 * hide internal work; the team's "Client view" preview runs as a team member, so
 * with `preview` the same filters are applied here by hand: only tasks marked
 * "Send to client", only client-board comments, one client, and nothing clickable.
 */

/** Clients have no "me" in the preview, so no comment shows Delete or Resolve. */
const PREVIEW_VIEWER: Pick<Profile, "id" | "kind"> = { id: "", kind: "client" };

const clientOnly = (comments: Comment[]) => comments.filter((c) => c.visibility === "client");

export async function PortalHome({
  month,
  clientId,
  showClient,
  homeHref,
}: {
  month?: string;
  /** Limit to one client (the preview). The real portal shows every client the person belongs to. */
  clientId?: string;
  showClient: boolean;
  /** The portal home: /portal, or the preview's /client-view/<client>. */
  homeHref: string;
}) {
  const { base, from, to } = monthRange(month);
  const meId = await getUserId();
  const [tasks, awaiting] = await Promise.all([
    fetchTasksInRange("publish_date", from, to, { clientVisibleOnly: true, client: clientId }),
    fetchTasks({ status: "client_review", sort: "publish", client: clientId }, meId, { clientVisibleOnly: true }),
  ]);
  return (
    <div className="space-y-8">
      {awaiting.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Waiting for your review ({awaiting.length})</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {awaiting.map((t) => (
              <Link key={t.id} href={`${homeHref}/posts/${t.id}`} className="card p-4 hover:border-zinc-400">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{t.title}</span>
                  <StatusBadge status={t.status} />
                </div>
                <div className="mt-1 text-xs text-zinc-500">
                  {[(t.platforms ?? []).join(" + "), t.content_type, t.publish_date && `Publishes ${fmtDate(t.publish_date, "EEE d MMM")}`]
                    .filter(Boolean)
                    .join(" · ")}
                  {showClient && t.client && ` · ${t.client.name}`}
                </div>
                {t.caption && <p className="mt-2 line-clamp-3 text-sm text-zinc-700">{t.caption}</p>}
              </Link>
            ))}
          </div>
        </section>
      )}
      <section>
        <h2 className="mb-3 font-semibold">Content calendar</h2>
        <Suspense>
          <Calendar
            month={format(base, "yyyy-MM")}
            field="publish"
            fields={["publish"]}
            linkBase={`${homeHref}/posts/`}
            canDrag={false}
            showClient={showClient}
            tasks={tasks.map((t) => ({
              id: t.id,
              title: t.title,
              status: t.status,
              priority: t.priority,
              platforms: t.platforms ?? [],
              content_type: t.content_type,
              date: t.publish_date!,
              client: t.client,
            }))}
          />
        </Suspense>
      </section>
    </div>
  );
}

export async function PortalPost({
  id,
  me,
  homeHref,
  preview,
}: {
  id: string;
  me: Pick<Profile, "id" | "kind">;
  /** The portal home: /portal, or the preview's /client-view/<client>. */
  homeHref: string;
  preview?: { clientId: string };
}) {
  // RLS limits the team list to people on this client.
  const [data, team] = await Promise.all([loadTask(id), getTeam()]);
  if (!data || (preview && data.task.client_id !== preview.clientId)) notFound();
  const { task, assets, clientPeople } = data;
  const comments = preview ? clientOnly(data.comments) : data.comments;
  // Pin counts on the thumbnails must not count internal notes either.
  const commentCounts = preview ? data.clientCommentCounts : data.commentCounts;
  const people = mergePeople(team, clientPeople);
  return (
    <div className="space-y-5">
      {preview && !task.client_visible && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          The client can&apos;t see this task yet. Turn on <strong>Send to client</strong> on the task to share it.
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <Link href={homeHref} className="btn-ghost">
          ← Calendar
        </Link>
        {preview && task.client_visible && (
          <CopyLinkButton path={`/portal/posts/${task.id}`} label="Copy client link" title="Link the client can open after signing in" />
        )}
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{task.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
            <StatusBadge status={task.status} />
            {task.platforms?.length > 0 && <span>{task.platforms.join(" + ")}</span>}
            {task.content_type && <span>· {task.content_type}</span>}
            {task.publish_date && <span>· Publishes {fmtDate(task.publish_date, "EEEE d MMMM")}</span>}
          </div>
        </div>
        <ClientDecision taskId={task.id} status={task.status} preview={!!preview} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Creative</h2>
            <AssetGrid assets={assets} hrefBase={`${homeHref}/posts/${task.id}/assets/`} commentCounts={commentCounts} />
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
          <CommentThread
            taskId={task.id}
            comments={comments}
            people={people}
            me={preview ? PREVIEW_VIEWER : me}
            canChooseVisibility={false}
            readOnly={!!preview}
          />
        </section>
      </div>
    </div>
  );
}

export async function PortalAsset({
  taskId,
  assetId,
  version,
  me,
  backHref,
  preview,
}: {
  taskId: string;
  assetId: string;
  version?: string;
  me: Pick<Profile, "id" | "kind">;
  backHref: string;
  preview?: { clientId: string };
}) {
  const [taskData, assetData, team] = await Promise.all([loadTask(taskId), loadAsset(assetId, version), getTeam()]);
  if (!taskData || !assetData || assetData.asset.task_id !== taskId) notFound();
  if (preview && taskData.task.client_id !== preview.clientId) notFound();
  return (
    <AssetReview
      {...assetData}
      comments={preview ? clientOnly(assetData.comments) : assetData.comments}
      people={mergePeople(team, taskData.clientPeople)}
      me={preview ? PREVIEW_VIEWER : me}
      taskId={taskId}
      taskTitle={taskData.task.title}
      backHref={backHref}
      isTeam={false}
      preview={!!preview}
    />
  );
}
