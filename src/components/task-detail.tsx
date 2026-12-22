import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTeam, getMyClients, getTeam, getReviewerIds, displayName } from "@/lib/auth";
import { getFieldConfig } from "@/lib/fields";
import { resolveSetup, stagesFor } from "@/lib/field-setup";
import { getWorkflow } from "@/lib/workflow-data";
import { TaskFiles } from "@/components/task-files";
import { CaptionCard } from "@/components/caption-card";
import { loadTask, mergePeople } from "@/lib/task-data";
import { TaskForm, TitleEditor } from "@/components/task-form";
import { CommentThread } from "@/components/comment-thread";
import { AssetGrid } from "@/components/asset-grid";
import { AssetUploader } from "@/components/asset-uploader";
import { InternalTag, ClientTag, PriorityBadge } from "@/components/badges";
import { PrioritySelect, StageSelect, StatusSelect } from "@/components/status-select";
import { timeAgo } from "@/lib/dates";
import { hasPriority } from "@/lib/constants";
import { canDeleteTask } from "@/lib/permissions";
import { CopyLinkButton } from "@/components/copy-link-button";
import { ReviewSection } from "@/components/review-section";
import { DuplicateTaskButton } from "@/components/duplicate-task";
import { SendToClientToggle } from "@/components/send-to-client";
import { ChevronRight, Eye, FolderOpen, History, Images, MessageSquare, SlidersHorizontal } from "lucide-react";

/** Task body, shared by the full page and the pop-up. The pop-up has its own Copy link in its header. */
export async function TaskDetail({ id, fullPage = false }: { id: string; fullPage?: boolean }) {
  // Everything the pop-up needs is fetched at once rather than in turn.
  const [me, data, clients, team, { options, fields, setups }, reviewerPool, workflow] = await Promise.all([
    requireTeam(), loadTask(id), getMyClients(), getTeam(), getFieldConfig(), getReviewerIds(), getWorkflow(),
  ]);
  if (!data) notFound();
  const { task, comments, assets, commentCounts, captions, clientPeople, files } = data;
  const people = mergePeople(team, clientPeople);
  const byId = new Map(people.map((p) => [p.id, p]));
  const canDelete = canDeleteTask(me.role, task.created_by, me.id);
  const stages = task.internal || !hasPriority(task.status)
    ? null
    : stagesFor(resolveSetup(task.client_id, options, fields, setups, workflow.hiddenBuiltins), task.stage);
  const canUpload = !!me.role?.upload_files;

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-zinc-500">
          {task.internal ? (
            <Link href="/internal" className="rounded-md px-1 py-0.5 transition hover:bg-zinc-100">
              <InternalTag category={task.category} />
            </Link>
          ) : (
            <Link href={`/clients/${task.client_id}`} className="rounded-md px-1 py-0.5 transition hover:bg-zinc-100">
              {task.client && <ClientTag client={task.client} />}
            </Link>
          )}
          <ChevronRight className="h-3.5 w-3.5 text-zinc-300" />
          <span className="text-xs font-medium text-zinc-500">Task</span>
          <div className="ml-auto flex flex-wrap items-center gap-0.5">
            {fullPage && <CopyLinkButton path={`/tasks/${task.id}`} />}
            {!!me.role?.create_tasks && <DuplicateTaskButton kind="task" id={task.id} />}
            {!task.internal && (
              <a
                href={`/client-view/${task.client_id}/posts/${task.id}`}
                className="btn-ghost text-xs"
                title="See this task exactly as the client sees it"
              >
                <Eye className="h-3.5 w-3.5" /> Client view
              </a>
            )}
            {task.client_visible && !task.internal && (
              <CopyLinkButton
                path={`/portal/posts/${task.id}`}
                label="Copy client link"
                title="Link the client can open after signing in with their email"
              />
            )}
          </div>
        </div>
        <TitleEditor task={task} editable={!!me.role?.edit_tasks} />
        <div className="flex flex-wrap items-center gap-2 px-1">
          <StatusSelect taskId={task.id} status={task.status} canSignOff={me.role ? me.role.approve_status : true} internal={task.internal} />
          {stages && <StageSelect taskId={task.id} stage={task.stage ?? null} stages={stages} />}
          {!hasPriority(task.status) ? null : me.role?.edit_tasks ? <PrioritySelect taskId={task.id} priority={task.priority} /> : <PriorityBadge priority={task.priority} />}
          {!task.internal && (
            <div className="w-full sm:ml-auto sm:w-auto">
              <SendToClientToggle taskId={task.id} visible={task.client_visible} canSend={me.role ? me.role.send_to_client : true} />
            </div>
          )}
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          {!task.internal && <ReviewSection kind="task" task={task} people={team} me={me} />}
          {!task.internal && (
            <CaptionCard
              taskId={task.id}
              caption={task.caption}
              canEdit={!!me.role?.edit_tasks}
              hint={task.client_visible ? "The client sees this caption and can suggest edits on their post." : "The client sees this once the post is sent to them."}
              history={
                captions.length > 1 && (
                  <details className="relative text-xs text-zinc-500">
                    <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1 font-medium hover:bg-zinc-100 hover:text-zinc-900">
                      <History className="h-3.5 w-3.5" /> {captions.length} versions
                    </summary>
                    <div className="absolute right-0 z-20 mt-2 max-h-80 w-80 space-y-3 overflow-auto rounded-xl border border-zinc-200 bg-white p-3 shadow-pop sm:w-96">
                      {captions.map((c) => (
                        <div key={c.id} className="border-b border-zinc-100 pb-2 last:border-0">
                          <div className="mb-1 text-[11px] text-zinc-400">
                            {displayName(byId.get(c.created_by ?? "") ?? null)} · {timeAgo(c.created_at)}
                          </div>
                          <p className="whitespace-pre-wrap text-xs text-zinc-700">{c.body}</p>
                        </div>
                      ))}
                    </div>
                  </details>
                )
              }
            />
          )}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Images /> Deliverables
                {assets.length > 0 && <span className="count bg-zinc-100 text-zinc-600">{assets.length}</span>}
              </h2>
              <span className="text-xs text-zinc-500">{task.internal ? "For internal review" : "What the client reviews"}</span>
            </div>
            {data.filedFolder && (
              <div className="flex items-center gap-2 border-b border-teal-100 bg-teal-50/60 px-5 py-2.5 text-sm text-teal-900">
                <FolderOpen className="h-4 w-4 shrink-0 text-teal-600" />
                <span className="min-w-0 flex-1 truncate" title={data.filedFolder.path}>
                  Saved to Vault in <span className="font-semibold">{data.filedFolder.path}</span>
                </span>
                <Link href={`/clients/${task.client_id}?view=files&folder=${data.filedFolder.id}`} className="shrink-0 font-medium text-teal-700 underline-offset-2 hover:underline">
                  Open folder
                </Link>
              </div>
            )}
            <div className="space-y-4 p-5">
              <AssetGrid assets={assets} hrefBase={`/tasks/${task.id}/assets/`} commentCounts={commentCounts} canDownload />
              {canUpload && <AssetUploader taskId={task.id} />}
            </div>
          </section>
          <TaskFiles taskId={task.id} files={files} vaultFiles={data.vaultFiles} vaultFolders={data.vaultFolders} clientId={task.internal ? null : task.client_id} canUpload={canUpload} canEditLinks={!!me.role?.edit_tasks} meId={me.id} names={Object.fromEntries(clientPeople.map((p) => [p.id, displayName(p)]))} />
          <section className="card" id="comments">
            <div className="card-header">
              <h2 className="card-title">
                <MessageSquare /> Comments
              </h2>
            </div>
            <div className="p-5">
              <CommentThread taskId={task.id} comments={comments} people={people} me={me} canChooseVisibility={!task.internal} canDeleteOthers={!!me.role?.delete_comments} />
            </div>
          </section>
        </div>
        <aside className="card h-fit lg:sticky lg:top-6">
          {/* The form draws the card's header itself, so its Saving / Saved note sits beside "Details". */}
          <TaskForm
            task={task}
            clients={clients}
            team={team}
            canDelete={canDelete}
            options={options}
            fields={fields}
            setups={setups}
            perms={me.role}
            reviewerPool={reviewerPool}
            heading={
              <h2 className="card-title">
                <SlidersHorizontal /> Details
              </h2>
            }
          />
        </aside>
      </div>
    </div>
  );
}
