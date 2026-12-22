import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { displayName, getTeam, getUserId } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { splitForClient } from "@/lib/vault-share";
import { PortalFiles, PostFiles } from "@/components/portal-files";
import { fetchTasks, fetchTasksInRange } from "@/lib/queries";
import { loadAsset, loadTask, mergePeople } from "@/lib/task-data";
import { monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { AssetGrid } from "@/components/asset-grid";
import { AssetReview } from "@/components/asset-review";
import { CommentThread } from "@/components/comment-thread";
import { StatusBadge } from "@/components/badges";
import { CaptionCard } from "./caption-card";
import { ClientDecision } from "@/components/client-decision";
import { CopyLinkButton } from "@/components/copy-link-button";
import { fmtDate } from "@/lib/dates";
import { ArrowLeft, ArrowRight, CalendarClock, CheckCircle2, EyeOff, Images, MessageSquare } from "lucide-react";
import type { Client, Comment, Profile, VaultFile, VaultFolder } from "@/lib/types";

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
    <div className="space-y-10">
      <div>
        <h1 className="page-title">Your content</h1>
        <p className="page-subtitle">
          {awaiting.length > 0
            ? `${awaiting.length} ${awaiting.length === 1 ? "post needs" : "posts need"} your review.`
            : "Here's everything we have planned for you."}
        </p>
      </div>
      {awaiting.length > 0 ? (
        <section>
          <h2 className="section-title mb-3 flex items-center gap-2">
            Waiting for your review <span className="count bg-amber-100 text-amber-800">{awaiting.length}</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {awaiting.map((t) => (
              <Link key={t.id} href={`${homeHref}/posts/${t.id}`} className="card group flex flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-pop">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-zinc-900">{t.title}</span>
                  <StatusBadge status={t.status} forClient />
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-500">
                  <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {[(t.platforms ?? []).join(" + "), t.content_type, t.publish_date && `Publishes ${fmtDate(t.publish_date, "EEE d MMM")}`]
                      .filter(Boolean)
                      .join(" · ")}
                    {showClient && t.client && ` · ${t.client.name}`}
                  </span>
                </div>
                {t.caption && <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-zinc-700">{t.caption}</p>}
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-600">
                  Review post <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> You&apos;re all caught up. Nothing is waiting for your review.
        </div>
      )}
      <section>
        <h2 className="section-title mb-3">Content calendar</h2>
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
  const files = data.files.filter((f) => f.from_client);
  const names = await namesOf(files.map((f) => f.created_by));
  return (
    <div className="space-y-6">
      {preview && !task.client_visible && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <EyeOff className="h-4 w-4 shrink-0" />
          <span>
            The client can&apos;t see this task yet. Turn on <strong>Send to client</strong> on the task to share it.
          </span>
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <Link href={homeHref} className="btn-ghost -ml-2.5 text-zinc-500">
          <ArrowLeft className="h-4 w-4" /> Calendar
        </Link>
        {preview && task.client_visible && (
          <CopyLinkButton path={`/portal/posts/${task.id}`} label="Copy client link" title="Link the client can open after signing in" />
        )}
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="page-title sm:text-[28px]">{task.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-zinc-500">
            <StatusBadge status={task.status} forClient />
            {(task.platforms?.length > 0 || task.content_type) && (
              <span>{[(task.platforms ?? []).join(" + "), task.content_type].filter(Boolean).join(" · ")}</span>
            )}
            {task.publish_date && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="h-4 w-4 text-zinc-400" /> Publishes {fmtDate(task.publish_date, "EEEE d MMMM")}
              </span>
            )}
          </div>
        </div>
        <ClientDecision taskId={task.id} status={task.status} preview={!!preview} />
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
              <AssetGrid assets={assets} hrefBase={`${homeHref}/posts/${task.id}/assets/`} commentCounts={commentCounts} />
              {assets.length > 0 && <p className="mt-3 text-xs text-zinc-500">Open a file to leave feedback on a specific spot, frame or page.</p>}
            </div>
          </section>
          <PostFiles
            taskId={task.id}
            clientName={task.client?.name ?? "Your"}
            files={files}
            names={names}
            meId={preview ? "" : me.id}
            open={!["scheduled", "published"].includes(task.status)}
            preview={!!preview || me.kind !== "client"}
          />
          <CaptionCard
            taskId={task.id}
            caption={task.caption}
            as="client"
            title="Caption"
            canEdit={!preview && me.kind === "client" && !["scheduled", "published"].includes(task.status)}
            hint="Your edit goes straight to the team, and they can see every earlier version."
          />
        </div>
        <section className="card h-fit lg:sticky lg:top-20">
          <div className="card-header">
            <h2 className="card-title">
              <MessageSquare /> Comments
            </h2>
          </div>
          <div className="p-5">
            <CommentThread
              taskId={task.id}
              comments={comments}
              people={people}
              me={preview ? PREVIEW_VIEWER : me}
              canChooseVisibility={false}
              readOnly={!!preview}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

/** Display names by id. A client can look up colleagues on the same client; anyone else is left out. */
async function namesOf(ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unique.length) return {};
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id,full_name,email").in("id", unique);
  return Object.fromEntries((data ?? []).map((p) => [p.id as string, displayName(p)]));
}

/** The client's Files page: what their side uploaded, and what the team shared from the vault. */
export async function PortalFilesPage({
  clients,
  selected,
  meId,
  preview = false,
}: {
  clients: Pick<Client, "id" | "name">[];
  /** Which client to show, for people on more than one. */
  selected?: string;
  meId: string;
  preview?: boolean;
}) {
  const client = clients.find((c) => c.id === selected) ?? clients[0];
  if (!client) return <p className="text-sm text-zinc-500">Nothing here yet.</p>;
  const supabase = await createClient();
  const [{ data: folders }, { data: files }] = await Promise.all([
    supabase.from("client_folders").select("*").eq("client_id", client.id).order("name"),
    supabase.from("client_files").select("*").eq("client_id", client.id).order("name"),
  ]);
  // The database already hides the rest from a client; the team's preview needs the same filter here.
  const { uploads, shared } = splitForClient((folders ?? []) as VaultFolder[], (files ?? []) as VaultFile[]);
  const names = await namesOf(uploads.files.filter((f) => f.from_client).map((f) => f.created_by));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Files</h1>
        <p className="page-subtitle">Send files to the Hattrick team, and find what they&apos;ve shared with you.</p>
      </div>
      {clients.length > 1 && (
        <div className="seg max-w-full overflow-x-auto">
          {clients.map((c) => (
            <Link key={c.id} href={`/portal/files?client=${c.id}`} data-active={c.id === client.id} className="seg-item">
              {c.name}
            </Link>
          ))}
        </div>
      )}
      <PortalFiles key={client.id} clientId={client.id} clientName={client.name} uploads={uploads} shared={shared} names={names} meId={meId} preview={preview} />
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
