import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { CalendarDays, Eye, FolderOpen, KeyRound, ListTodo, Plus, SlidersHorizontal } from "lucide-react";
import { displayName, requireTeam, getTeam, getUserId, getJobRoles, getMyClients } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchTasks, fetchTasksInRange, readFilters } from "@/lib/queries";
import { getFieldConfig } from "@/lib/fields";
import { getWorkflow } from "@/lib/workflow-data";
import { resolveSetup } from "@/lib/field-setup";
import { ClientFieldsSetup } from "@/components/client-fields-setup";
import { columnFor, monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { CalendarFilters } from "@/components/calendar-filters";
import { TaskFilters } from "@/components/task-filters";
import { TaskTable } from "@/components/task-table";
import { Avatar, ClientAvatar } from "@/components/badges";
import { EditClientButton } from "@/components/edit-client-button";
import { ClientVault } from "@/components/client-vault";
import { ClientLogins } from "@/components/client-logins";
import { vaultKeyConfigured } from "@/lib/vault-crypto";
import type { Client, ClientLogin, FiledPost, Profile, VaultFile, VaultFolder } from "@/lib/types";
import { pageMeta, clientName } from "@/lib/page-meta";

const CLIENT_VIEWS: Record<string, string> = { list: "Tasks", fields: "Fields", files: "Files", logins: "Logins" };

export async function generateMetadata({ params, searchParams }: PageProps<"/clients/[id]">) {
  const [{ id }, { view }] = await Promise.all([params, searchParams]);
  const name = await clientName(id);
  const section = typeof view === "string" ? CLIENT_VIEWS[view] : undefined;
  return pageMeta(name && section ? `${section} · ${name}` : name, "Client");
}

export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const view = (["list", "fields", "files", "logins"] as const).find((v) => v === sp.view) ?? "calendar";
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const { base, from, to } = monthRange(g("m"));
  const field = columnFor(g("date"));
  const meId = await getUserId();
  const supabase = await createClient();
  // Fetch the client, its people, the team and the tasks all at once.
  const [me, { data: client }, { data: memberRows }, team, tasks, roles, { options, fields, setups }, clients] = await Promise.all([
    requireTeam(),
    supabase.from("clients").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("client_members")
      .select("profile:profiles(id,full_name,email,avatar_url,kind,job_role)")
      .eq("client_id", id),
    getTeam(),
    view === "fields" || view === "files" || view === "logins"
      ? Promise.resolve([])
      : view === "list"
      ? fetchTasks({ ...readFilters(sp), client: id }, meId)
      : fetchTasksInRange(field.column, from, to, {
          client: id, assignee: g("assignee"), platform: g("platform"), campaign: g("campaign"), meId,
        }),
    getJobRoles(),
    getFieldConfig(),
    getMyClients(),
  ]);
  // Filters list only what this client uses.
  const setup = resolveSetup(id, options, fields, setups, (await getWorkflow()).hiddenBuiltins);
  const labels = (kind: "platform" | "tag" | "campaign" | "stage") => setup.options(kind).map((o) => o.label);
  const platforms = setup.shows("platforms") ? labels("platform") : [];
  const tags = setup.shows("tags") ? labels("tag") : [];
  const stages = setup.shows("stage") ? labels("stage") : [];
  const campaigns = setup.shows("campaign") ? labels("campaign") : [];
  if (!client) notFound();
  const members = (memberRows ?? []).map((r) => r.profile as unknown as Profile).filter(Boolean);

  const tab = (v: string, label: string, icon: React.ReactNode) => (
    <Link
      href={`/clients/${id}${v === "calendar" ? "" : `?view=${v}`}`}
      data-active={view === v}
      title={label}
      className="seg-item flex-1 sm:flex-none [&>svg]:h-4 [&>svg]:w-4"
    >
      {icon}
      {/* On phones only the open tab shows its name, so all five fit. */}
      <span className={view === v ? "" : "hidden sm:inline"}>{label}</span>
    </Link>
  );

  const canSeeLogins = !!me.role?.view_logins;
  let body: React.ReactNode;
  if (view === "files") {
    const [{ data: folders, error: e1 }, { data: files, error: e2 }] = await Promise.all([
      supabase.from("client_folders").select("*").eq("client_id", id).order("name"),
      supabase.from("client_files").select("*").eq("client_id", id).order("name"),
    ]);
    // The posts behind the auto-filed folders, for their status and publish date.
    const filedFrom = ((folders ?? []) as VaultFolder[]).some((f) => f.auto_task_id)
      ? await supabase.from("tasks").select("id,title,status,publish_date").eq("client_id", id).in("status", ["scheduled", "published"])
      : { data: [] };
    body = e1 || e2 ? (
      <VaultSetupNote />
    ) : (
      <ClientVault
        key={id}
        clientId={id}
        folders={(folders ?? []) as VaultFolder[]}
        files={(files ?? []) as VaultFile[]}
        posts={(filedFrom.data ?? []) as FiledPost[]}
        canEdit={!!me.role?.upload_files}
        canShare={!!me.role?.send_to_client}
        names={Object.fromEntries(members.map((m) => [m.id, displayName(m)]))}
        meId={me.id}
        initialFolder={g("folder") ?? null}
      />
    );
  } else if (view === "logins") {
    if (!canSeeLogins) {
      body = <p className="card p-5 text-sm text-zinc-600">Your role can&apos;t see client logins. Ask an admin to turn on “See and edit client logins” for your role.</p>;
    } else {
      // The encrypted password stays on the server; the page only learns whether one is saved.
      const { data, error } = await supabase
        .from("client_logins")
        .select("id,client_id,platform,username,url,notes,updated_at,secret")
        .eq("client_id", id)
        .order("platform");
      const logins: ClientLogin[] = (data ?? []).map(({ secret, ...l }) => ({ ...l, has_secret: !!secret }) as ClientLogin);
      body = error ? <VaultSetupNote /> : <ClientLogins clientId={id} logins={logins} keyConfigured={vaultKeyConfigured()} />;
    }
  } else if (view === "fields") {
    body = (
      <ClientFieldsSetup
        client={{ id: client.id, name: client.name }}
        clients={clients.filter((c) => c.id !== id).map((c) => ({ id: c.id, name: c.name }))}
        options={options.filter((o) => !o.client_id || o.client_id === id)}
        fields={fields.filter((f) => !f.client_id || f.client_id === id)}
        setup={setups.find((s) => s.client_id === id) ?? null}
        canEdit={!!(me.role?.setup_client_fields || me.role?.manage_fields)}
      />
    );
  } else if (view === "list") {
    body = (
      <div className="space-y-4">
        <Suspense>
          <TaskFilters clients={[]} total={tasks.length} stages={stages} team={team} roles={roles} platforms={platforms} tags={tags} campaigns={campaigns} hide={["client"]} />
        </Suspense>
        <TaskTable tasks={tasks} showClient={false} />
      </div>
    );
  } else {
    body = (
      <div className="space-y-3">
        <Suspense>
          <CalendarFilters team={team} platforms={platforms} campaigns={campaigns} />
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
              platforms: t.platforms ?? [],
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
          <ClientAvatar client={client} size={48} />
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
          <div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto lg:w-auto">
            <div className="seg w-full sm:w-auto">
              {tab("calendar", "Calendar", <CalendarDays />)}
              {tab("list", "Tasks", <ListTodo />)}
              {tab("files", "Files", <FolderOpen />)}
              {canSeeLogins && tab("logins", "Logins", <KeyRound />)}
              {tab("fields", "Fields", <SlidersHorizontal />)}
            </div>
            {me.role?.manage_clients && <EditClientButton client={client as Client} />}
            <Link href={`/client-view/${id}`} className="btn-secondary" title="See this client's dashboard and calendar as they see it">
              <Eye className="h-4 w-4" /> Client view
            </Link>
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

function VaultSetupNote() {
  return (
    <div className="card p-5 text-sm text-zinc-600">
      The client vault needs a one-time database update: run <code className="font-mono text-xs">supabase/migrations/0011_client_vault.sql</code> in
      the Supabase SQL Editor, then reload this page.
    </div>
  );
}
