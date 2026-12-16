import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTeam, getMyClients, getTeam, displayName } from "@/lib/auth";
import { getCampaigns, getTaskFields, getTaskOptions } from "@/lib/fields";
import { TaskFiles } from "@/components/task-files";
import { loadTask, mergePeople } from "@/lib/task-data";
import { TaskForm, TitleEditor } from "@/components/task-form";
import { CommentThread } from "@/components/comment-thread";
import { AssetGrid } from "@/components/asset-grid";
import { AssetUploader } from "@/components/asset-uploader";
import { InternalTag, ClientTag, PriorityBadge, StatusBadge } from "@/components/badges";
import { timeAgo } from "@/lib/dates";
import { canDeleteTask } from "@/lib/permissions";
import { CopyLinkButton } from "@/components/copy-link-button";

/** Task body, shared by the full page and the pop-up. The pop-up has its own Copy link in its header. */
export async function TaskDetail({ id, fullPage = false }: { id: string; fullPage?: boolean }) {
  // Everything the pop-up needs is fetched at once rather than in turn.
  const [me, data, clients, team, options, fields, campaigns] = await Promise.all([
    requireTeam(), loadTask(id), getMyClients(), getTeam(), getTaskOptions(), getTaskFields(), getCampaigns(),
  ]);
  if (!data) notFound();
  const { task, comments, assets, commentCounts, captions, clientPeople, files } = data;
  const people = mergePeople(team, clientPeople);
  const byId = new Map(people.map((p) => [p.id, p]));
  const canDelete = canDeleteTask(me.role, task.created_by, me.id);
  const canUpload = !!me.role?.upload_files;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-500">
        {task.internal ? (
          <Link href="/internal" className="hover:underline">
            <InternalTag category={task.category} />
          </Link>
        ) : (
          <Link href={`/clients/${task.client_id}`} className="hover:underline">
            {task.client && <ClientTag name={task.client.name} color={task.client.color} />}
          </Link>
        )}
        <span>/</span>
        <StatusBadge status={task.status} />
        <PriorityBadge priority={task.priority} />
        {task.client_visible && <span className="chip bg-amber-100 text-amber-800">Visible to client</span>}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {fullPage && <CopyLinkButton path={`/tasks/${task.id}`} />}
          {!task.internal && (
            <a
              href={`/client-view/${task.client_id}/posts/${task.id}`}
              className="btn-ghost text-xs"
              title="See this task exactly as the client sees it"
            >
              👁 Client view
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
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {task.caption && (
            <section className="card p-5">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-semibold">Copy + caption</h2>
                {captions.length > 1 && (
                  <details className="relative text-xs text-zinc-500">
                    <summary className="cursor-pointer">{captions.length} versions</summary>
                    <div className="absolute right-0 z-20 mt-2 max-h-80 w-96 space-y-3 overflow-auto rounded-lg border border-zinc-200 bg-white p-3 shadow-lg">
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
                )}
              </div>
              <p className="whitespace-pre-wrap text-sm text-zinc-800">{task.caption}</p>
            </section>
          )}
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">
              Deliverables{" "}
              <span className="text-xs font-normal text-zinc-500">· {task.internal ? "for internal review" : "what the client reviews"}</span>
            </h2>
            <div className="space-y-4">
              <AssetGrid assets={assets} hrefBase={`/tasks/${task.id}/assets/`} commentCounts={commentCounts} />
              {canUpload && <AssetUploader taskId={task.id} />}
            </div>
          </section>
          <TaskFiles taskId={task.id} files={files} canUpload={canUpload} canEditLinks={!!me.role?.edit_tasks} meId={me.id} />
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Comments</h2>
            <CommentThread taskId={task.id} comments={comments} people={people} me={me} canChooseVisibility={!task.internal} canDeleteOthers={!!me.role?.delete_comments} />
          </section>
        </div>
        <aside className="card h-fit p-5">
          <TaskForm
            task={task}
            clients={clients}
            team={team}
            canDelete={canDelete}
            options={options}
            fields={fields}
            campaigns={campaigns}
            perms={me.role}
          />
        </aside>
      </div>
    </div>
  );
}
