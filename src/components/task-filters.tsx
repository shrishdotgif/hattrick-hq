"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { DEADLINE_FILTERS, mergeJobRoles } from "@/lib/constants";
import { useWorkflow } from "./workflow-provider";
import type { Client, Profile } from "@/lib/types";

export function TaskFilters({
  clients,
  team,
  hide = [],
  roles = [],
  platforms = [],
  tags = [],
  campaigns = [],
  showInternal = false,
  categories = [],
}: {
  clients: Pick<Client, "id" | "name">[];
  team: Pick<Profile, "id" | "full_name" | "email">[];
  hide?: ("client" | "assignee")[];
  /** Internal roles to offer (built-in + custom). */
  roles?: string[];
  platforms?: string[];
  tags?: string[];
  /** Campaign names in use (for the clients shown). */
  campaigns?: string[];
  /** Offer "Internal" and "Client work only" in the client filter. */
  showInternal?: boolean;
  /** Internal task categories to filter by. */
  categories?: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const wf = useWorkflow();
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
          {showInternal && <option value="internal">Internal &amp; ops</option>}
          {showInternal && <option value="clients">Client work only</option>}
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      {!hide.includes("assignee") && (
        <select className={sel("assignee")} value={sp.get("assignee") ?? ""} onChange={(e) => set("assignee", e.target.value)}>
          <optgroup label="Doing the work">
            <option value="">Anyone</option>
            <option value="me">Assigned to me</option>
            <option value="none">Unassigned</option>
          </optgroup>
          <optgroup label="Reviewing">
            <option value="review-me">Assigned to me for review</option>
            <option value="review-none">Needs a reviewer</option>
          </optgroup>
          <optgroup label="People">
            {team.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name || p.email}
              </option>
            ))}
          </optgroup>
        </select>
      )}
      <select className={sel("role")} value={sp.get("role") ?? ""} onChange={(e) => set("role", e.target.value)}>
        <option value="">Any role</option>
        {(roles.length ? [...new Set([...roles, sp.get("role") ?? ""].filter(Boolean))] : mergeJobRoles([sp.get("role")])).map((r) => (
          <option key={r}>{r}</option>
        ))}
      </select>
      {platforms.length > 0 && (
        <select className={sel("platform")} value={sp.get("platform") ?? ""} onChange={(e) => set("platform", e.target.value)}>
          <option value="">Any platform</option>
          {withCurrent(platforms, sp.get("platform")).map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      )}
      {campaigns.length > 0 && (
        <select className={sel("campaign")} value={sp.get("campaign") ?? ""} onChange={(e) => set("campaign", e.target.value)}>
          <option value="">Any campaign</option>
          {withCurrent(campaigns, sp.get("campaign")).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      )}
      {categories.length > 0 && (
        <select className={sel("category")} value={sp.get("category") ?? ""} onChange={(e) => set("category", e.target.value)}>
          <option value="">Any category</option>
          {withCurrent(categories, sp.get("category")).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      )}
      {tags.length > 0 && (
        <select className={sel("tag")} value={sp.get("tag") ?? ""} onChange={(e) => set("tag", e.target.value)}>
          <option value="">Any tag</option>
          {withCurrent(tags, sp.get("tag")).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      )}
      <select className={sel("priority")} value={sp.get("priority") ?? ""} onChange={(e) => set("priority", e.target.value)}>
        <option value="">Any priority</option>
        <option value="urgent,high">Urgent + High</option>
        {wf.prioritiesFor(sp.get("priority") ?? undefined).map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
      <select className={sel("status")} value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)}>
        <option value="">Open (not published or done)</option>
        <option value="all">All statuses</option>
        {wf.allStatuses.filter((s) => !s.hidden || s.value === sp.get("status")).map((s) => (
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

/** Keep a value picked from a link in the list even if it's no longer an option. */
function withCurrent(list: string[], current: string | null) {
  return current && !list.includes(current) ? [...list, current] : list;
}
