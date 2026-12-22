"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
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
  stages = [],
  total,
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
  /** Creative stages in use (for the clients shown). */
  stages?: string[];
  /** How many tasks the filters leave, for the phone panel's button. */
  total?: number;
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

  const sel = (key: string) => `input md:!w-auto md:shrink-0 md:!py-1.5 ${sp.get(key) ? "!border-brand-300 !bg-brand-50/60 text-brand-800" : ""}`;
  const active = [...sp.keys()].filter((k) => k !== "sort" && k !== "view").length > 0;
  const stageLabel = wf.label("stage", "Stage");
  const panel = useRef<HTMLDialogElement>(null);
  // Clearing on a client's page keeps you on its Tasks tab. On phones, "Mine" is a tab
  // above the list rather than a filter, so the panel leaves it alone.
  const mine = sp.get("assignee") === "me";
  const clear = (keepMine = false) => {
    const keep = new URLSearchParams();
    if (sp.get("view")) keep.set("view", sp.get("view")!);
    if (keepMine && mine) keep.set("assignee", "me");
    setQ("");
    router.replace(keep.size ? `${pathname}?${keep}` : pathname);
  };

  // The same pick-lists sit in a row on desktop and in a panel on phones.
  const fields: { key: string; label: string; show: boolean; control: ReactNode }[] = [
    {
      key: "client",
      label: "Client",
      show: !hide.includes("client"),
      control: (
        <select aria-label="Client" className={sel("client")} value={sp.get("client") ?? ""} onChange={(e) => set("client", e.target.value)}>
          <option value="">All clients</option>
          {showInternal && <option value="internal">Internal &amp; ops</option>}
          {showInternal && <option value="clients">Client work only</option>}
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: "assignee",
      label: wf.label("assignees", "Assigned to"),
      show: !hide.includes("assignee"),
      control: (
        <select aria-label={wf.label("assignees", "Assigned to")} className={sel("assignee")} value={sp.get("assignee") ?? ""} onChange={(e) => set("assignee", e.target.value)}>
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
      ),
    },
    {
      key: "role",
      label: "Role",
      show: true,
      control: (
        <select aria-label="Role" className={sel("role")} value={sp.get("role") ?? ""} onChange={(e) => set("role", e.target.value)}>
          <option value="">Any role</option>
          {(roles.length ? [...new Set([...roles, sp.get("role") ?? ""].filter(Boolean))] : mergeJobRoles([sp.get("role")])).map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      ),
    },
    {
      key: "platform",
      label: wf.label("platforms", "Platforms"),
      show: platforms.length > 0,
      control: (
        <select aria-label={wf.label("platforms", "Platforms")} className={sel("platform")} value={sp.get("platform") ?? ""} onChange={(e) => set("platform", e.target.value)}>
          <option value="">Any platform</option>
          {withCurrent(platforms, sp.get("platform")).map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      ),
    },
    {
      key: "campaign",
      label: wf.label("campaign", "Campaign / series"),
      show: campaigns.length > 0,
      control: (
        <select aria-label={wf.label("campaign", "Campaign / series")} className={sel("campaign")} value={sp.get("campaign") ?? ""} onChange={(e) => set("campaign", e.target.value)}>
          <option value="">Any campaign</option>
          {withCurrent(campaigns, sp.get("campaign")).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      ),
    },
    {
      key: "category",
      label: "Category",
      show: categories.length > 0,
      control: (
        <select aria-label="Category" className={sel("category")} value={sp.get("category") ?? ""} onChange={(e) => set("category", e.target.value)}>
          <option value="">Any category</option>
          {withCurrent(categories, sp.get("category")).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      ),
    },
    {
      key: "tag",
      label: wf.label("tags", "Tags"),
      show: tags.length > 0,
      control: (
        <select aria-label={wf.label("tags", "Tags")} className={sel("tag")} value={sp.get("tag") ?? ""} onChange={(e) => set("tag", e.target.value)}>
          <option value="">Any tag</option>
          {withCurrent(tags, sp.get("tag")).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      ),
    },
    {
      key: "priority",
      label: wf.label("priority", "Priority"),
      show: true,
      control: (
        <select aria-label={wf.label("priority", "Priority")} className={sel("priority")} value={sp.get("priority") ?? ""} onChange={(e) => set("priority", e.target.value)}>
          <option value="">Any priority</option>
          <option value="urgent,high">Urgent + High</option>
          {wf.prioritiesFor(sp.get("priority") ?? undefined).map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: "status",
      label: wf.label("status", "Status"),
      show: true,
      control: (
        <select aria-label={wf.label("status", "Status")} className={sel("status")} value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)}>
          <option value="">Open (not published or done)</option>
          <option value="all">All statuses</option>
          {wf.allStatuses.filter((s) => !s.hidden || s.value === sp.get("status")).map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: "stage",
      label: stageLabel,
      show: stages.length > 0,
      control: (
        <select aria-label={stageLabel} className={sel("stage")} value={sp.get("stage") ?? ""} onChange={(e) => set("stage", e.target.value)}>
          <option value="">Any {stageLabel.toLowerCase()}</option>
          <option value="none">No {stageLabel.toLowerCase()} set</option>
          {withCurrent(stages, sp.get("stage") === "none" ? null : sp.get("stage")).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      ),
    },
    {
      key: "deadline",
      label: wf.label("deadline", "Deadline"),
      show: true,
      control: (
        <select aria-label={wf.label("deadline", "Deadline")} className={sel("deadline")} value={sp.get("deadline") ?? ""} onChange={(e) => set("deadline", e.target.value)}>
          <option value="">Any deadline</option>
          {DEADLINE_FILTERS.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: "sort",
      label: "Sort by",
      show: true,
      control: (
        <select aria-label="Sort by" className={sel("sort")} value={sp.get("sort") ?? ""} onChange={(e) => set("sort", e.target.value)}>
          <option value="">Sort: deadline</option>
          <option value="priority">Sort: priority</option>
          <option value="publish">Sort: publish date</option>
          <option value="updated">Sort: recently updated</option>
        </select>
      ),
    },
  ].filter((x) => x.show);
  const stage = sp.get("stage") ?? "";
  const picked = fields.filter((x) => x.key !== "sort" && sp.get(x.key) && !(x.key === "assignee" && mine)).length;

  return (
    <>
      {/* Phones: search and one Filters button */}
      <div className="flex gap-2 md:hidden">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks…" aria-label="Search tasks" className="input h-10 !pl-9" />
        </label>
        <button type="button" onClick={() => panel.current?.showModal()} className={`btn-secondary h-10 ${picked ? "!border-brand-300 !bg-brand-50 !text-brand-800" : ""}`}>
          <SlidersHorizontal className="h-4 w-4 opacity-60" /> Filters
          {picked > 0 && <span className="count bg-brand-600 text-white">{picked}</span>}
        </button>
      </div>
      <dialog
        ref={panel}
        aria-label="Filters"
        onClick={(e) => e.target === e.currentTarget && panel.current?.close()}
        className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-white shadow-pop backdrop:bg-zinc-900/40 md:hidden"
      >
        <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-zinc-200" />
          <div className="mb-4 flex h-8 items-center justify-between">
            <h2 className="section-title">Filters</h2>
            {(picked > 0 || sp.get("sort") || q) && (
              <button type="button" onClick={() => clear(true)} className="btn-ghost -mr-2.5">
                Clear all
              </button>
            )}
          </div>
          {stages.length > 0 && (
            <fieldset className="mb-4">
              <legend className="label">{stageLabel}</legend>
              <div className="flex flex-wrap gap-1.5">
                {[["", "Any"], ...withCurrent(stages, stage === "none" ? null : stage || null).map((s) => [s, s]), ["none", "Not set"]].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={stage === value}
                    onClick={() => set("stage", value)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium ring-1 ring-inset ${stage === value ? "bg-brand-50 text-brand-800 ring-brand-300" : "bg-white text-zinc-600 ring-zinc-200"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            {fields
              .filter((x) => x.key !== "stage")
              .map((x) => (
                <div key={x.key} className="min-w-0">
                  <span className="label">{x.label}</span>
                  {x.control}
                </div>
              ))}
          </div>
          <button type="button" onClick={() => panel.current?.close()} className="btn mt-5 h-11 w-full">
            {total === undefined ? "Show tasks" : `Show ${total} ${total === 1 ? "task" : "tasks"}`}
          </button>
        </div>
      </dialog>

      {/* Tablet and up: everything in a row */}
      <div className="hidden flex-wrap items-center gap-2 md:flex">
        <label className="relative shrink-0">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks…" aria-label="Search tasks" className="input !w-56 !py-1.5 !pl-8" />
        </label>
        {fields.map((x) => (
          <Fragment key={x.key}>{x.control}</Fragment>
        ))}
        {active && (
          <button type="button" onClick={() => clear()} className="btn-ghost shrink-0">
            <X className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      </div>
    </>
  );
}

/** Keep a value picked from a link in the list even if it's no longer an option. */
function withCurrent(list: string[], current: string | null) {
  return current && !list.includes(current) ? [...list, current] : list;
}
