"use client";

import { useState, useTransition } from "react";
import {
  createClientAccount, deleteInvite, inviteUser, removeUser, setMembership, updateClientAccount, updateProfile,
} from "@/app/actions/admin";
import { CLIENT_COLORS, JOB_ROLES } from "@/lib/constants";
import type { Client, Profile } from "@/lib/types";
import { Avatar, ClientDot, ClientMark } from "./badges";
import { EditClientButton } from "./edit-client-button";

type Invite = { email: string; kind: string; app_role: string; job_role: string | null; client_ids: string[] };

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
  return { pending, error, run };
}

export function AdminPanel({
  meId,
  clients,
  people,
  members,
  invites,
}: {
  meId: string;
  clients: Client[];
  people: Profile[];
  members: { client_id: string; user_id: string }[];
  invites: Invite[];
}) {
  const [tab, setTab] = useState<"people" | "clients" | "invite">("people");
  const active = clients.filter((c) => !c.archived);
  const isMember = (c: string, u: string) => members.some((m) => m.client_id === c && m.user_id === u);

  return (
    <div className="space-y-5 pt-3">
      <div className="flex w-fit gap-1 rounded-lg bg-zinc-100 p-1 text-sm">
        {(
          [
            ["people", `People (${people.length})`],
            ["clients", `Clients (${active.length})`],
            ["invite", `Invite${invites.length ? ` (${invites.length} pending)` : ""}`],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 font-medium ${tab === k ? "bg-white shadow-sm" : "text-zinc-500"}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === "people" && <People meId={meId} people={people} clients={active} isMember={isMember} />}
      {tab === "clients" && <Clients clients={clients} people={people} isMember={isMember} />}
      {tab === "invite" && <InviteForm clients={active} invites={invites} />}
    </div>
  );
}

function People({
  meId,
  people,
  clients,
  isMember,
}: {
  meId: string;
  people: Profile[];
  clients: Client[];
  isMember: (c: string, u: string) => boolean;
}) {
  const { pending, error, run } = useAction();
  return (
    <div className="space-y-2">
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="px-4 py-2.5">Person</th>
              <th className="px-3 py-2.5">Access</th>
              <th className="px-3 py-2.5">Role</th>
              <th className="px-3 py-2.5">Clients they can see</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id} className="border-b border-zinc-100 align-top last:border-0">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Avatar profile={p} size={28} />
                    <div>
                      <div className="font-medium">{p.full_name || p.email}</div>
                      <div className="text-xs text-zinc-500">{p.email}</div>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">
                  {p.kind === "client" ? (
                    <span className="chip bg-amber-100 text-amber-800">Client</span>
                  ) : (
                    <select
                      disabled={pending}
                      value={p.app_role}
                      onChange={(e) => run(() => updateProfile(p.id, { app_role: e.target.value }))}
                      className="input !w-auto !py-1 text-xs"
                    >
                      <option value="admin">Admin (all clients)</option>
                      <option value="manager">Manager</option>
                      <option value="member">Member</option>
                    </select>
                  )}
                </td>
                <td className="px-3 py-3">
                  {p.kind === "team" && (
                    <select
                      disabled={pending}
                      value={p.job_role ?? ""}
                      onChange={(e) => run(() => updateProfile(p.id, { job_role: e.target.value || null }))}
                      className="input !w-auto !py-1 text-xs"
                    >
                      <option value="">—</option>
                      {JOB_ROLES.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="px-3 py-3">
                  {p.app_role === "admin" && p.kind === "team" ? (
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
                              on ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 text-zinc-500 hover:border-zinc-400"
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
                  {p.id !== meId && (
                    <button
                      disabled={pending}
                      className="text-xs text-zinc-400 hover:text-red-600"
                      onClick={() => confirm(`Remove ${p.email} from every client?`) && run(() => removeUser(p.id))}
                    >
                      Revoke all
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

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
                className={`h-6 w-6 rounded-full ${color === c ? "ring-2 ring-zinc-900 ring-offset-2" : ""}`}
                style={{ background: c }}
                aria-label={c}
              />
            ))}
          </div>
        </div>
        <button disabled={pending} className="btn">
          Add client
        </button>
        {error && <p className="w-full text-sm text-red-600">{error}</p>}
      </form>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {clients.map((c) => {
          const team = people.filter((p) => isMember(c.id, p.id));
          return (
            <div key={c.id} className={`card p-4 ${c.archived ? "opacity-50" : ""}`}>
              <div className="flex items-center gap-2">
                <ClientMark client={c} size={c.logo_key ? 28 : 14} />
                <span className="min-w-0 truncate font-semibold">{c.name}</span>
                <EditClientButton client={c} label="Edit" className="ml-auto text-xs text-zinc-500 hover:text-zinc-900" />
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
                    <a href={c.website} target="_blank" rel="noreferrer" className="block truncate text-zinc-500 underline">
                      {c.website.replace(/^https?:\/\//, "")}
                    </a>
                  )}
                </div>
              )}
              <div className="mt-3 text-xs text-zinc-500">
                {team.length === 0 ? "Nobody assigned yet (admins still see it)." : team.map((p) => p.full_name || p.email).join(", ")}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function InviteForm({ clients, invites }: { clients: Client[]; invites: Invite[] }) {
  const { pending, error, run } = useAction();
  const [kind, setKind] = useState<"team" | "client">("team");
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <form
        className="card space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          run(() => inviteUser(f), () => {
            setDone(String(f.get("email")));
            form.reset();
          });
        }}
      >
        <h2 className="font-semibold">Invite someone</h2>
        <div className="flex gap-1 rounded-lg bg-zinc-100 p-1 text-sm">
          {(["team", "client"] as const).map((k) => (
            <button
              type="button"
              key={k}
              onClick={() => setKind(k)}
              className={`flex-1 rounded-md px-3 py-1.5 font-medium ${kind === k ? "bg-white shadow-sm" : "text-zinc-500"}`}
            >
              {k === "team" ? "Hattrick team member" : "Client"}
            </button>
          ))}
        </div>
        <input type="hidden" name="kind" value={kind} />
        <div>
          <label className="label">Email</label>
          <input name="email" type="email" required className="input" placeholder={kind === "team" ? "name@hattrick…" : "name@client.com"} />
          <p className="mt-1 text-xs text-zinc-500">
            {kind === "team" ? "They sign in with Google using this email." : "They sign in with a link sent to this email."}
          </p>
        </div>
        {kind === "team" && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Access</label>
              <select name="app_role" className="input" defaultValue="member">
                <option value="member">Member</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin (all clients)</option>
              </select>
            </div>
            <div>
              <label className="label">Role</label>
              <select name="job_role" className="input">
                <option value="">—</option>
                {JOB_ROLES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </div>
          </div>
        )}
        <div>
          <label className="label">{kind === "team" ? "Clients they work on" : "Their company"}</label>
          <div className="flex flex-wrap gap-2">
            {clients.map((c) => (
              <label key={c.id} className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-2.5 py-1 text-xs">
                <input type={kind === "client" ? "radio" : "checkbox"} name="client_ids" value={c.id} />
                <ClientDot color={c.color} className="!h-2 !w-2" />
                {c.name}
              </label>
            ))}
            {clients.length === 0 && <span className="text-xs text-zinc-400">Add a client first.</span>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button disabled={pending} className="btn">
            Send invite
          </button>
          {done && !error && <span className="text-sm text-emerald-600">Invited {done}</span>}
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      </form>
      <div className="card p-5">
        <h2 className="mb-3 font-semibold">Pending invites</h2>
        {invites.length === 0 && <p className="text-sm text-zinc-400">None.</p>}
        <div className="divide-y divide-zinc-100">
          {invites.map((i) => (
            <div key={i.email} className="flex items-center gap-2 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{i.email}</div>
                <div className="text-xs text-zinc-500">
                  {i.kind === "client" ? "Client" : `${i.app_role}${i.job_role ? ` · ${i.job_role}` : ""}`} ·{" "}
                  {i.client_ids.map((id) => clients.find((c) => c.id === id)?.name).filter(Boolean).join(", ") || "no clients"}
                </div>
              </div>
              <button disabled={pending} onClick={() => run(() => deleteInvite(i.email))} className="text-xs text-zinc-400 hover:text-red-600">
                Cancel
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
