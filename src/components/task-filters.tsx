"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { DEADLINE_FILTERS, JOB_ROLES, PRIORITIES, STATUSES } from "@/lib/constants";
import type { Client, Profile } from "@/lib/types";

export function TaskFilters({
  clients,
  team,
  hide = [],
}: {
  clients: Pick<Client, "id" | "name">[];
  team: Pick<Profile, "id" | "full_name" | "email">[];
  hide?: ("client" | "assignee")[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");

  function set(key: string, value: string) {
    const next = new URLSearchParams(sp.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`);
  }

  useEffect(() => {
    const t = setTimeout(() => {
      if ((sp.get("q") ?? "") !== q) set("q", q);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const sel = (key: string) => `input !w-auto shrink-0 !py-1.5 ${sp.get(key) ? "!border-brand-300 !bg-brand-50/60 text-brand-800" : ""}`;
  const active = [...sp.keys()].filter((k) => k !== "sort").length > 0;

  return (
    <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
      <label className="relative shrink-0">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks…" className="input !w-44 !py-1.5 !pl-8 md:!w-56" />
      </label>
      {!hide.includes("client") && (
        <select className={sel("client")} value={sp.get("client") ?? ""} onChange={(e) => set("client", e.target.value)}>
          <option value="">All clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      {!hide.includes("assignee") && (
        <select className={sel("assignee")} value={sp.get("assignee") ?? ""} onChange={(e) => set("assignee", e.target.value)}>
          <option value="">Anyone</option>
          <option value="me">Assigned to me</option>
          <option value="none">Unassigned</option>
          {team.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name || p.email}
            </option>
          ))}
        </select>
      )}
      <select className={sel("role")} value={sp.get("role") ?? ""} onChange={(e) => set("role", e.target.value)}>
        <option value="">All roles</option>
        {JOB_ROLES.map((r) => (
          <option key={r}>{r}</option>
        ))}
      </select>
      <select className={sel("priority")} value={sp.get("priority") ?? ""} onChange={(e) => set("priority", e.target.value)}>
        <option value="">Any priority</option>
        <option value="urgent,high">Urgent + High</option>
        {PRIORITIES.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
      <select className={sel("status")} value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)}>
        <option value="">Open (not published)</option>
        <option value="all">All statuses</option>
        {STATUSES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <select className={sel("deadline")} value={sp.get("deadline") ?? ""} onChange={(e) => set("deadline", e.target.value)}>
        <option value="">Any deadline</option>
        {DEADLINE_FILTERS.map((d) => (
          <option key={d.value} value={d.value}>
            {d.label}
          </option>
        ))}
      </select>
      <select className={sel("sort")} value={sp.get("sort") ?? ""} onChange={(e) => set("sort", e.target.value)}>
        <option value="">Sort: deadline</option>
        <option value="priority">Sort: priority</option>
        <option value="publish">Sort: publish date</option>
        <option value="updated">Sort: recently updated</option>
      </select>
      {active && (
        <button onClick={() => router.replace(pathname)} className="btn-ghost shrink-0">
          <X className="h-3.5 w-3.5" /> Clear
        </button>
      )}
    </div>
  );
}
