"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { useWorkflow } from "./workflow-provider";
import type { Client, Profile } from "@/lib/types";

type Person = Pick<Profile, "id" | "full_name" | "email">;

/** The Review tray's filters. "Assigned to me for review" is the default, like "Assigned to me" in My tasks. */
export function ReviewFilters({
  clients,
  reviewers,
  submitters,
  showInternal,
  tab,
}: {
  clients: Pick<Client, "id" | "name">[];
  /** People whose role can review. */
  reviewers: Person[];
  /** Everyone on the team (who sent it for review). */
  submitters: Person[];
  showInternal: boolean;
  tab: string;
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

  const sel = (key: string, on?: boolean) =>
    `input !w-auto shrink-0 !py-1.5 ${on ?? sp.get(key) ? "!border-brand-300 !bg-brand-50/60 text-brand-800" : ""}`;
  const active = [...sp.keys()].some((k) => k !== "tab" && k !== "sort");

  return (
    <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
      <label className="relative shrink-0">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reviews…" className="input !w-44 !py-1.5 !pl-8 md:!w-56" />
      </label>
      <select
        aria-label="Reviewer"
        className={sel("reviewer", true)}
        value={sp.get("reviewer") ?? ""}
        onChange={(e) => set("reviewer", e.target.value)}
      >
        <option value="">Assigned to me for review</option>
        <option value="anyone">Anyone&apos;s reviews</option>
        {reviewers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.full_name || p.email}
          </option>
        ))}
      </select>
      <select aria-label="Client" className={sel("client")} value={sp.get("client") ?? ""} onChange={(e) => set("client", e.target.value)}>
        <option value="">All clients</option>
        {showInternal && <option value="internal">Internal &amp; ops</option>}
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {tab !== "reviewed" && (
        <select aria-label="Sent by" className={sel("submitter")} value={sp.get("submitter") ?? ""} onChange={(e) => set("submitter", e.target.value)}>
          <option value="">Anyone sent it</option>
          {submitters.map((p) => (
            <option key={p.id} value={p.id}>
              Sent by {p.full_name || p.email}
            </option>
          ))}
        </select>
      )}
      <select aria-label="Priority" className={sel("priority")} value={sp.get("priority") ?? ""} onChange={(e) => set("priority", e.target.value)}>
        <option value="">Any priority</option>
        <option value="urgent,high">Urgent + High</option>
        {wf.prioritiesFor().map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
      {tab !== "reviewed" && (
        <select aria-label="Sort" className={sel("sort")} value={sp.get("sort") ?? ""} onChange={(e) => set("sort", e.target.value)}>
          <option value="">Sort: waiting longest</option>
          <option value="deadline">Sort: deadline</option>
          <option value="priority">Sort: priority</option>
        </select>
      )}
      {active && (
        <button
          onClick={() => router.replace(`${pathname}${sp.get("tab") ? `?tab=${sp.get("tab")}` : ""}`)}
          className="btn-ghost shrink-0"
        >
          <X className="h-3.5 w-3.5" /> Clear
        </button>
      )}
    </div>
  );
}
