"use client";

import { useEffect, useState, useTransition } from "react";
import { roleReviewLoad } from "@/app/actions/reviews";
import {
  createClientAccount, createRole, deleteInvite, deleteRole, inviteUser, removeUser, renameRole, resendInvite,
  setMembership, setPersonRole, setRolePermission, updateClientAccount, updateInvite,
} from "@/app/actions/admin";
import { CLIENT_COLORS } from "@/lib/constants";
import {
  DELETE_SCOPES, PERMISSION_GROUPS, isAdminRole, roleSummary, type DeleteScope, type Role,
} from "@/lib/permissions";
import type { Client, Profile, TaskField, TaskOption } from "@/lib/types";
import { Avatar, ClientDot, ClientMark } from "./badges";
import { EditableAvatar } from "./profile-picture";
import { EditClientButton } from "./edit-client-button";
import { FieldsAdmin } from "./fields-admin";
import { StorageCleanup } from "./storage-cleanup";
import { BrandingSettings, type BrandingValues } from "./branding-settings";

type Invite = { email: string; kind: string; role_id?: string | null; job_role: string | null; client_ids: string[] };
type Tab = "people" | "clients" | "roles" | "fields" | "workspace" | "storage" | "invite";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string } | { ok: boolean } | undefined | void>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r && "error" in r && r.error) setError(r.error);
      else {
        setError(null);
        after?.();
      }
    });
  return { pending, error, setError, run };
}

const NEEDS_MIGRATION_NOTE =
  "Roles need a one-time database update before they can be edited: run supabase/migrations/0004_roles_permissions.sql in the Supabase SQL Editor.";

export function AdminPanel({
  me,
  clients,
  people,
  members,
  invites,
  roles,
  options = [],
  fields = [],
  branding,
}: {
  me: Profile;
  clients: Client[];
  people: Profile[];
  members: { client_id: string; user_id: string }[];
  invites: Invite[];
  roles: Role[];
  options?: TaskOption[];
  fields?: TaskField[];
  branding?: BrandingValues;
}) {
  const perms = me.role;
  const tabs = [
    perms?.manage_team && (["people", `People (${people.length})`] as const),
    perms?.manage_clients && (["clients", `Clients (${clients.filter((c) => !c.archived).length})`] as const),
    perms?.manage_roles && (["roles", `Roles (${roles.length})`] as const),
    perms?.manage_fields && (["fields", "Task fields"] as const),
    perms?.manage_team && branding && (["workspace", "Workspace"] as const),
    isAdminRole(perms) && (["storage", "Storage"] as const),
    perms?.manage_team && (["invite", `Invite${invites.length ? ` (${invites.length} pending)` : ""}`] as const),
  ].filter(Boolean) as (readonly [Tab, string])[];
  const [tab, setTab] = useState<Tab>(tabs[0]?.[0] ?? "people");
  const active = clients.filter((c) => !c.archived);
  const isMember = (c: string, u: string) => members.some((m) => m.client_id === c && m.user_id === u);
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const migrated = roles.length > 0;

  return (
    <div className="space-y-5">
      <div className="seg max-w-full overflow-x-auto">
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} data-active={tab === k} className="seg-item whitespace-nowrap">
            {label}
          </button>
        ))}
      </div>
      {!migrated && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{NEEDS_MIGRATION_NOTE}</p>}
      {tab === "people" && <People me={me} people={people} clients={active} isMember={isMember} roles={roles} roleById={roleById} />}
      {tab === "clients" && <Clients clients={clients} people={people} isMember={isMember} />}
      {tab === "roles" && migrated && <Roles roles={roles} people={people} invites={invites} />}
      {tab === "fields" && <FieldsAdmin options={options} fields={fields} clients={active.map((c) => ({ id: c.id, name: c.name }))} />}
      {tab === "workspace" && branding && <BrandingSettings branding={branding} />}
      {tab === "storage" && <StorageCleanup />}
      {tab === "invite" && <InviteTab me={me} clients={active} invites={invites} roles={roles} roleById={roleById} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

function People({
  me,
  people,
  clients,
  isMember,
  roles,
  roleById,
}: {
  me: Profile;
  people: Profile[];
  clients: Client[];
  isMember: (c: string, u: string) => boolean;
  roles: Role[];
  roleById: Map<string, Role>;
}) {
  const { pending, error, run } = useAction();
  const meIsAdmin = isAdminRole(me.role);
  const adminCount = people.filter((p) => p.kind === "team" && isAdminRole(roleById.get(p.role_id ?? ""))).length;
  return (
    <div className="space-y-2">
      <p className="text-sm text-zinc-500">A person&apos;s role decides what they can see and do. Change it any time; it applies on their next click.</p>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="card overflow-x-auto">
        <table className="table min-w-[720px]">
          <thead>
            <tr>
              <th className="px-4 py-2.5 font-medium">Person</th>
              <th className="px-3 py-2.5 font-medium">Role</th>
              <th className="px-3 py-2.5 font-medium">Clients they can see</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {people.map((p) => {
              const role = roleById.get(p.role_id ?? "");
              const isAdmin = isAdminRole(role);
              const lockedForMe = !meIsAdmin && isAdmin;
              const lastAdmin = isAdmin && adminCount <= 1;
              return (
                <tr key={p.id} className="border-b border-zinc-100 align-top last:border-0">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      {me.role?.manage_team ? <EditableAvatar person={p} size={30} /> : <Avatar profile={p} size={30} />}
                      <div>
                        <div className="font-medium">
                          {p.full_name || p.email}
                          {p.id === me.id && <span className="font-normal text-zinc-400"> (you)</span>}
                        </div>
                        <div className="text-xs text-zinc-500">{p.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {p.kind === "client" ? (
                      <span className="chip bg-amber-50 text-amber-800 ring-amber-600/20">Client</span>
                    ) : roles.length ? (
                      <>
                        <select
                          aria-label={`Role for ${p.full_name || p.email}`}
                          disabled={pending || lockedForMe}
                          value={p.role_id ?? ""}
                          onChange={(e) => run(() => setPersonRole(p.id, e.target.value))}
                          className="input !w-auto !py-1.5 text-sm"
                        >
                          {!p.role_id && <option value="">—</option>}
                          {roles.map((r) => (
                            <option key={r.id} value={r.id} disabled={isAdminRole(r) && !meIsAdmin}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        {lastAdmin && p.id === me.id && (
                          <p className="mt-1.5 max-w-56 text-xs text-amber-700">
                            You&apos;re the only Admin. Make someone else Admin before changing your own role.
                          </p>
                        )}
                      </>
                    ) : (
                      <span className="text-zinc-600">{p.job_role ?? p.app_role}</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {role?.all_clients && p.kind === "team" ? (
                      <span className="text-xs text-zinc-500">All clients</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {clients.map((c) => {
                          const on = isMember(c.id, p.id);
                          return (
                            <button
                              key={c.id}
                              disabled={pending}
                              onClick={() => run(() => setMembership(c.id, p.id, !on))}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
                                on ? "border-brand-200 bg-brand-50 font-medium text-brand-800" : "border-dashed border-zinc-300 text-zinc-500 hover:border-zinc-400 hover:text-zinc-700"
                              }`}
                            >
                              <ClientDot color={c.color} className="!h-2 !w-2" />
                              {c.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {p.id !== me.id && (
                      <button
                        disabled={pending}
                        className="text-xs text-zinc-400 hover:text-rose-600"
                        onClick={() => confirm(`Remove ${p.email} from every client?`) && run(() => removeUser(p.id))}
                      >
                        Revoke all
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

function Clients({
  clients,
  people,
  isMember,
}: {
  clients: Client[];
  people: Profile[];
  isMember: (c: string, u: string) => boolean;
}) {
  const { pending, error, run } = useAction();
  const [color, setColor] = useState(CLIENT_COLORS[clients.length % CLIENT_COLORS.length]);
  const [name, setName] = useState("");
  return (
    <div className="space-y-4">
      <form
        className="card flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData();
          f.set("name", name);
          f.set("color", color);
          run(() => createClientAccount(f), () => {
            setName("");
            setColor(CLIENT_COLORS[(CLIENT_COLORS.indexOf(color) + 1) % CLIENT_COLORS.length]);
          });
        }}
      >
        <div className="min-w-52 flex-1">
          <label className="label">New client</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Client name" className="input" />
        </div>
        <div>
          <label className="label">Colour</label>
          <div className="flex gap-1 py-2">
            {CLIENT_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setColor(c)}
                className={`h-6 w-6 rounded-full ${color === c ? "ring-2 ring-zinc-900 ring-offset-2 ring-offset-white" : ""}`}
                style={{ background: c }}
                aria-label={c}
              />
            ))}
          </div>
        </div>
        <button disabled={pending} className="btn">
          Add client
        </button>
        {error && <p className="w-full text-sm text-rose-600">{error}</p>}
      </form>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {clients.map((c) => {
          const team = people.filter((p) => isMember(c.id, p.id));
          return (
            <div key={c.id} className={`card p-4 ${c.archived ? "opacity-50" : ""}`}>
              <div className="flex items-center gap-2">
                <ClientMark client={c} size={c.logo_key ? 28 : 14} />
                <span className="min-w-0 truncate font-semibold">{c.name}</span>
                <EditClientButton client={c} label="Edit" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900" />
                <button
                  disabled={pending}
                  onClick={() => run(() => updateClientAccount(c.id, { archived: !c.archived }))}
                  className="text-xs text-zinc-400 hover:text-zinc-900"
                >
                  {c.archived ? "Unarchive" : "Archive"}
                </button>
              </div>
              {(c.contact_name || c.contact_email || c.website) && (
                <div className="mt-2 space-y-0.5 text-xs text-zinc-600">
                  {(c.contact_name || c.contact_email) && (
                    <div className="truncate">{[c.contact_name, c.contact_email].filter(Boolean).join(" · ")}</div>
                  )}
                  {c.website && (
                    <a href={c.website} target="_blank" rel="noreferrer" className="block truncate text-brand-700 hover:underline">
                      {c.website.replace(/^https?:\/\//, "")}
                    </a>
                  )}
                </div>
              )}
              <div className="mt-3 text-xs text-zinc-500">
                {team.length === 0 ? "Nobody assigned yet." : team.map((p) => p.full_name || p.email).join(", ")}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

function Roles({ roles, people, invites }: { roles: Role[]; people: Profile[]; invites: Invite[] }) {
  const { pending, error, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [copyFrom, setCopyFrom] = useState(roles.find((r) => r.builtin === "member")?.id ?? roles[0]?.id ?? "");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const [reviewOff, setReviewOff] = useState<Role | null>(null);
  const peopleOn = (r: Role) => people.filter((p) => p.kind === "team" && p.role_id === r.id).length;
  const invitesOn = (r: Role) => invites.filter((i) => i.role_id === r.id).length;

  const copyName = (base: string) => {
    let n = `${base} copy`;
    for (let i = 2; roles.some((r) => r.name.toLowerCase() === n.toLowerCase()); i++) n = `${base} copy ${i}`;
    return n.slice(0, 40);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-2xl text-sm text-zinc-500">
          Each person has one role, and the role decides what they can see and do. A change here applies to everyone with that role. Admin always has everything, so nobody gets locked out.
        </p>
        {!adding && (
          <button className="btn" onClick={() => setAdding(true)}>
            + New role
          </button>
        )}
      </div>
      {adding && (
        <form
          className="card flex flex-wrap items-end gap-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => createRole(newName, copyFrom), () => {
              setAdding(false);
              setNewName("");
            });
          }}
        >
          <div className="min-w-52 flex-1">
            <label className="label" htmlFor="new-role-name">Role name</label>
            <input id="new-role-name" value={newName} onChange={(e) => setNewName(e.target.value)} required maxLength={40} autoFocus placeholder="e.g. Motion designer" className="input" />
          </div>
          <div className="min-w-52">
            <label className="label" htmlFor="new-role-copy">Start with the same access as</label>
            <select id="new-role-copy" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className="input">
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          <button disabled={pending} className="btn">Add role</button>
          <button type="button" className="btn-secondary" onClick={() => setAdding(false)}>Cancel</button>
        </form>
      )}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm" style={{ minWidth: 300 + roles.length * 150 }}>
          <thead>
            <tr className="border-b border-zinc-200">
              <th className="w-72 px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-500">What they can do</th>
              {roles.map((r) => {
                const n = peopleOn(r);
                return (
                  <th key={r.id} className="px-2 py-3 text-center align-top font-normal">
                    {renaming?.id === r.id ? (
                      <form
                        className="mx-auto flex max-w-40 flex-col gap-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          run(() => renameRole(r.id, renaming.name), () => setRenaming(null));
                        }}
                      >
                        <input
                          aria-label={`New name for ${r.name}`}
                          value={renaming.name}
                          onChange={(e) => setRenaming({ id: r.id, name: e.target.value })}
                          onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                          maxLength={40}
                          autoFocus
                          className="input !py-1 text-center text-sm"
                        />
                        <div className="flex justify-center gap-1">
                          <button disabled={pending} className="btn !px-2 !py-1 text-xs">Save</button>
                          <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setRenaming(null)}>Cancel</button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-col items-center gap-0.5">
                        <div className="flex items-center gap-1 font-semibold text-zinc-900">
                          {r.name}
                          {isAdminRole(r) && <LockIcon />}
                        </div>
                        <div className="text-xs text-zinc-500">{n === 1 ? "1 person" : `${n} people`}</div>
                        <div className="mt-1 flex gap-0.5 text-xs">
                          {!isAdminRole(r) && (
                            <button disabled={pending} className="rounded px-1.5 py-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900" onClick={() => setRenaming({ id: r.id, name: r.name })}>
                              Rename
                            </button>
                          )}
                          <button disabled={pending} className="rounded px-1.5 py-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900" onClick={() => run(() => createRole(copyName(r.name), r.id))}>
                            Copy
                          </button>
                          {!isAdminRole(r) && roles.length > 1 && (
                            <button disabled={pending} className="rounded px-1.5 py-1 text-rose-700 hover:bg-rose-50" onClick={() => setDeleting(r)}>
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {PERMISSION_GROUPS.map((g) => (
              <PermissionGroup key={g.title} group={g} roles={roles} pending={pending} run={run} onReviewOff={setReviewOff} />
            ))}
          </tbody>
        </table>
      </div>
      {reviewOff && <ReviewOffDialog role={reviewOff} onClose={() => setReviewOff(null)} />}
      {deleting && (
        <DeleteRoleDialog
          role={deleting}
          roles={roles}
          people={peopleOn(deleting)}
          invites={invitesOn(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function PermissionGroup({
  group,
  roles,
  pending,
  run,
  onReviewOff,
}: {
  group: (typeof PERMISSION_GROUPS)[number];
  roles: Role[];
  pending: boolean;
  run: ReturnType<typeof useAction>["run"];
  /** Turning reviewing off asks first: it takes people off tasks they review. */
  onReviewOff: (r: Role) => void;
}) {
  return (
    <>
      <tr className="border-b border-zinc-100 bg-zinc-50/80">
        <td colSpan={roles.length + 1} className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          {group.title}
        </td>
      </tr>
      {group.rows.map((row) => (
        <tr key={row.key} className="border-b border-zinc-100 last:border-0">
          <td className="px-4 py-2.5">
            <div className="font-medium text-zinc-900">{row.label}</div>
            {row.hint && <div className="text-xs text-zinc-500">{row.hint}</div>}
          </td>
          {roles.map((r) => {
            const locked = isAdminRole(r);
            const label = `${row.label} for ${r.name}`;
            return (
              <td key={r.id} className="px-2 py-2 text-center">
                {row.kind === "bool" && (
                  <input
                    type="checkbox"
                    aria-label={label}
                    checked={!!r[row.key]}
                    disabled={locked || pending}
                    onChange={(e) =>
                      row.key === "review_tasks" && !e.target.checked
                        ? onReviewOff(r)
                        : run(() => setRolePermission(r.id, row.key, e.target.checked))
                    }
                    className="h-[18px] w-[18px] cursor-pointer accent-brand-600 disabled:cursor-default"
                  />
                )}
                {row.kind === "clients" && (
                  <select
                    aria-label={label}
                    value={r.all_clients ? "all" : "assigned"}
                    disabled={locked || pending}
                    onChange={(e) => run(() => setRolePermission(r.id, "all_clients", e.target.value === "all"))}
                    className="input !w-auto !py-1 text-xs"
                  >
                    <option value="all">All clients</option>
                    <option value="assigned">Assigned only</option>
                  </select>
                )}
                {row.kind === "delete" && (
                  <select
                    aria-label={label}
                    value={r.delete_tasks}
                    disabled={locked || pending}
                    onChange={(e) => run(() => setRolePermission(r.id, "delete_tasks", e.target.value as DeleteScope))}
                    className="input !w-auto !py-1 text-xs"
                  >
                    {DELETE_SCOPES.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                )}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}

function LockIcon() {
  return (
    <svg role="img" aria-label="Locked: Admin always has everything" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function ReviewOffDialog({ role, onClose }: { role: Role; onClose: () => void }) {
  const { pending, error, run } = useAction();
  const [tasks, setTasks] = useState<{ title: string; others: number }[] | null>(null);
  useEffect(() => {
    let live = true;
    roleReviewLoad(role.id).then((r) => live && setTasks(r.tasks));
    return () => {
      live = false;
    };
  }, [role.id]);
  const orphaned = (tasks ?? []).filter((t) => t.others === 0).length;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-off-title"
        className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-pop ring-1 ring-zinc-900/5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="review-off-title" className="text-lg font-semibold">Turn off reviewing for {role.name}?</h2>
        {tasks === null ? (
          <p className="text-sm text-zinc-500">Checking which tasks they review…</p>
        ) : tasks.length === 0 ? (
          <p className="text-sm leading-relaxed text-zinc-600">
            Nobody on this role is reviewing an open task. They won&apos;t be offered as reviewers from now on.
          </p>
        ) : (
          <>
            <p className="text-sm leading-relaxed text-zinc-600">
              People on this role review <b>{tasks.length} open {tasks.length === 1 ? "task" : "tasks"}</b>. They come off as reviewers; other reviewers stay.
              {orphaned > 0 && ` ${orphaned === 1 ? "1 task is" : `${orphaned} tasks are`} left with no reviewer and will show under Needs a reviewer.`}
            </p>
            <ul className="max-h-48 space-y-1 overflow-auto rounded-lg bg-zinc-50 p-3 text-xs text-zinc-600">
              {tasks.map((t, i) => (
                <li key={i} className="flex gap-1.5">
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  {t.others === 0 ? (
                    <span className="shrink-0 font-medium text-amber-700">no reviewer left</span>
                  ) : (
                    <span className="shrink-0 text-zinc-400">{t.others} other {t.others === 1 ? "reviewer" : "reviewers"}</span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button disabled={pending || tasks === null} className="btn" onClick={() => run(() => setRolePermission(role.id, "review_tasks", false), onClose)}>
            Turn off
          </button>
        </div>
      </div>
    </div>
  );
}

function DeleteRoleDialog({
  role,
  roles,
  people,
  invites,
  onClose,
}: {
  role: Role;
  roles: Role[];
  people: number;
  invites: number;
  onClose: () => void;
}) {
  const { pending, error, run } = useAction();
  const targets = roles.filter((r) => r.id !== role.id);
  const [moveTo, setMoveTo] = useState(targets.find((r) => r.builtin === "member")?.id ?? targets[0]?.id ?? "");
  const total = people + invites;
  const who = [people && (people === 1 ? "1 person" : `${people} people`), invites && (invites === 1 ? "1 pending invite" : `${invites} pending invites`)]
    .filter(Boolean)
    .join(" and ");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-role-title"
        className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-pop ring-1 ring-zinc-900/5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="delete-role-title" className="text-lg font-semibold">Delete the {role.name} role?</h2>
        <p className="text-sm leading-relaxed text-zinc-600">
          {total ? `${who} ${total === 1 ? "has" : "have"} this role. Pick the role they move to. ` : "Nobody has this role right now. "}
          Tasks that ask for a {role.name} switch to the new role too.
        </p>
        <div>
          <label className="label" htmlFor="move-to">Move them to</label>
          <select id="move-to" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} className="input">
            {targets.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Keep it</button>
          <button
            disabled={pending || !moveTo}
            className="btn-danger"
            onClick={() => run(() => deleteRole(role.id, moveTo), onClose)}
          >
            {total ? `Move ${total} and delete` : "Delete role"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Invite
// ---------------------------------------------------------------------------

function InviteTab({
  me,
  clients,
  invites,
  roles,
  roleById,
}: {
  me: Profile;
  clients: Client[];
  invites: Invite[];
  roles: Role[];
  roleById: Map<string, Role>;
}) {
  const { pending, error, run } = useAction();
  const meIsAdmin = isAdminRole(me.role);
  const offered = roles.filter((r) => meIsAdmin || !isAdminRole(r));
  const defaultRole = offered.find((r) => r.builtin === "member")?.id ?? offered[0]?.id ?? "";
  const [kind, setKind] = useState<"team" | "client">("team");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState(defaultRole);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [copyFrom, setCopyFrom] = useState(defaultRole);
  const [picked, setPicked] = useState<string[]>([]);
  const [done, setDone] = useState<string | null>(null);
  const role = roleById.get(roleId);
  const allClients = kind === "team" && !creating && !!role?.all_clients;
  const canCreate = !!me.role?.manage_roles && roles.length > 0;

  const toggle = (id: string) =>
    setPicked((cur) => (kind === "client" ? [id] : cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <form
        className="card space-y-5 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData();
          f.set("email", email);
          f.set("kind", kind);
          if (kind === "team") {
            if (creating) {
              f.set("new_role_name", newName);
              f.set("copy_from", copyFrom);
            } else f.set("role_id", roleId);
          }
          if (!allClients) picked.forEach((id) => f.append("client_ids", id));
          run(() => inviteUser(f), () => {
            setDone(email);
            setEmail("");
            setPicked([]);
            setCreating(false);
            setNewName("");
          });
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="section-title">Invite someone</h2>
          <div className="seg">
            {(["team", "client"] as const).map((k) => (
              <button
                type="button"
                key={k}
                onClick={() => {
                  setKind(k);
                  setPicked([]);
                }}
                data-active={kind === k}
                className="seg-item"
              >
                {k === "team" ? "Team" : "Client"}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="invite-email">Email</label>
          <input id="invite-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input" placeholder={kind === "team" ? "name@hattrick…" : "name@client.com"} />
          <p className="mt-1.5 text-xs text-zinc-500">
            {kind === "team" ? "They sign in with Google using this email." : "They sign in with a link sent to this email."}
          </p>
        </div>
        {kind === "team" && (
          <div>
            <div className="mb-1 flex items-baseline justify-between">
              <label className="label !mb-0" htmlFor={creating ? "invite-new-role" : "invite-role"}>Role</label>
              {canCreate && (
                <button type="button" className="text-xs font-medium text-brand-700 hover:text-brand-800" onClick={() => setCreating((c) => !c)}>
                  {creating ? "Pick an existing role" : "+ New role"}
                </button>
              )}
            </div>
            {creating ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="invite-new-role"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                    maxLength={40}
                    autoFocus
                    placeholder="e.g. Motion designer"
                    className="input min-w-0 flex-1 basis-44"
                  />
                  <select aria-label="Start with the same access as" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className="input min-w-0 flex-1 basis-44">
                    {offered.map((r) => (
                      <option key={r.id} value={r.id}>Same access as {r.name}</option>
                    ))}
                  </select>
                </div>
                <p className="mt-1.5 text-xs text-zinc-500">Fine-tune its access later on the Roles tab.</p>
              </>
            ) : roles.length ? (
              <>
                <select id="invite-role" value={roleId} onChange={(e) => setRoleId(e.target.value)} className="input">
                  {offered.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
                {role && <p className="mt-1.5 text-xs text-zinc-500">{roleSummary(role)}</p>}
              </>
            ) : (
              <p className="text-xs text-amber-700">{NEEDS_MIGRATION_NOTE}</p>
            )}
          </div>
        )}
        <div>
          <div className="label">{kind === "team" ? "Clients" : "Their company"}</div>
          {allClients ? (
            <p className="text-xs text-zinc-500">This role sees every client, so there&apos;s nothing to pick.</p>
          ) : (
            <ClientPills clients={clients} picked={picked} onToggle={toggle} />
          )}
        </div>
        <div className="flex items-center gap-3 border-t border-zinc-100 pt-5">
          <button disabled={pending || (kind === "team" && !roles.length)} className="btn">Send invite</button>
          {done && !error && <span className="text-sm text-emerald-600">Invited {done}</span>}
          {error && <span className="text-sm text-rose-600">{error}</span>}
        </div>
      </form>
      <PendingInvites invites={invites} clients={clients} roles={offered} roleById={roleById} />
    </div>
  );
}

function ClientPills({ clients, picked, onToggle }: { clients: Client[]; picked: string[]; onToggle: (id: string) => void }) {
  if (!clients.length) return <span className="text-xs text-zinc-400">Add a client first.</span>;
  return (
    <div className="flex flex-wrap gap-2">
      {clients.map((c) => {
        const on = picked.includes(c.id);
        return (
          <button
            type="button"
            key={c.id}
            aria-pressed={on}
            onClick={() => onToggle(c.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
              on ? "border-brand-200 bg-brand-50 font-medium text-brand-800" : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
            }`}
          >
            <ClientDot color={c.color} className="!h-2 !w-2" />
            {c.name}
          </button>
        );
      })}
    </div>
  );
}

function PendingInvites({
  invites,
  clients,
  roles,
  roleById,
}: {
  invites: Invite[];
  clients: Client[];
  roles: Role[];
  roleById: Map<string, Role>;
}) {
  const { pending, error, run } = useAction();
  const [editing, setEditing] = useState<{ email: string; role_id: string; client_ids: string[] } | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const clientNames = (ids: string[]) => ids.map((id) => clients.find((c) => c.id === id)?.name).filter(Boolean).join(", ");
  return (
    <div className="card p-6">
      <h2 className="section-title mb-3">Pending invites</h2>
      {invites.length === 0 && <p className="rounded-lg bg-zinc-50 px-3 py-6 text-center text-sm text-zinc-500 ring-1 ring-zinc-200/60 ring-inset">No pending invites.</p>}
      {error && <p className="mb-2 text-sm text-rose-600">{error}</p>}
      <div>
        {invites.map((i) => {
          const role = roleById.get(i.role_id ?? "");
          const isEditing = editing?.email === i.email;
          return (
            <div key={i.email} className="border-t border-zinc-100 py-3 first:border-0">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{i.email}</div>
                  <div className="text-xs text-zinc-500">
                    {i.kind === "client" ? "Client" : role?.name ?? i.job_role ?? "Team"}
                    {" · "}
                    {role?.all_clients && i.kind === "team" ? "All clients" : clientNames(i.client_ids) || "no clients"}
                    {sent === i.email && <span className="text-emerald-600"> · Sent again</span>}
                  </div>
                </div>
                {!isEditing && (
                  <>
                    {i.kind === "team" && roles.length > 0 && (
                      <button
                        disabled={pending}
                        className="btn-secondary !px-2.5 !py-1 text-xs"
                        onClick={() => setEditing({ email: i.email, role_id: i.role_id ?? roles[0].id, client_ids: i.client_ids })}
                      >
                        Edit
                      </button>
                    )}
                    <details className="relative">
                      <summary aria-label={`More actions for ${i.email}`} className="cursor-pointer list-none rounded-md px-2 py-1 text-zinc-500 hover:bg-zinc-100">
                        ⋯
                      </summary>
                      <div className="absolute right-0 z-20 mt-1 w-36 rounded-lg border border-zinc-200 bg-white py-1 text-sm shadow-pop">
                        <button
                          disabled={pending}
                          className="block w-full px-3 py-1.5 text-left hover:bg-zinc-50"
                          onClick={(e) => {
                            (e.currentTarget.closest("details") as HTMLDetailsElement).open = false;
                            run(() => resendInvite(i.email), () => setSent(i.email));
                          }}
                        >
                          Resend email
                        </button>
                        <button
                          disabled={pending}
                          className="block w-full px-3 py-1.5 text-left text-rose-700 hover:bg-rose-50"
                          onClick={() => confirm(`Cancel the invite for ${i.email}?`) && run(() => deleteInvite(i.email))}
                        >
                          Cancel invite
                        </button>
                      </div>
                    </details>
                  </>
                )}
              </div>
              {isEditing && editing && (
                <div className="mt-3 space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                  <div>
                    <label className="label" htmlFor={`edit-role-${i.email}`}>Role</label>
                    <select
                      id={`edit-role-${i.email}`}
                      value={editing.role_id}
                      onChange={(e) => setEditing({ ...editing, role_id: e.target.value })}
                      className="input"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </select>
                  </div>
                  {!roleById.get(editing.role_id)?.all_clients && (
                    <div>
                      <div className="label">Clients</div>
                      <ClientPills
                        clients={clients}
                        picked={editing.client_ids}
                        onToggle={(id) =>
                          setEditing({
                            ...editing,
                            client_ids: editing.client_ids.includes(id) ? editing.client_ids.filter((x) => x !== id) : [...editing.client_ids, id],
                          })
                        }
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      disabled={pending}
                      className="btn !py-1.5 text-xs"
                      onClick={() => run(() => updateInvite(i.email, { role_id: editing.role_id, client_ids: editing.client_ids }), () => setEditing(null))}
                    >
                      Save
                    </button>
                    <button className="btn-secondary !py-1.5 text-xs" onClick={() => setEditing(null)}>Cancel</button>
                    <span className="text-xs text-zinc-500">Applies when they first sign in. No email is sent.</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
