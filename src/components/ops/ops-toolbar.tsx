"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import type { Profile } from "@/lib/types";
import { useWorkflow } from "@/components/workflow-provider";

/** Views, "mine", categories and filters for the tracker. Everything lives in the URL. */
export function OpsToolbar({ categories, people }: { categories: string[]; people: Pick<Profile, "id" | "full_name" | "email">[] }) {
  const wf = useWorkflow();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [, start] = useTransition();
  const [q, setQ] = useState(sp.get("q") ?? "");

  const href = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    return `${pathname}${qs ? `?${qs}` : ""}`;
  };
  const set = (changes: Record<string, string | null>) => start(() => router.replace(href(changes), { scroll: false }));

  // Search as you type, without a request per key.
  useEffect(() => {
    if (q === (sp.get("q") ?? "")) return;
    const t = setTimeout(() => set({ q }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const mine = sp.get("mine") === "1";
  const category = sp.get("category");
  const filtered = !!(category || sp.get("person") || sp.get("priority") || sp.get("q") || sp.get("done"));

  const chip = (label: string, value: string | null) => (
    <Link
      key={label}
      href={href({ category: value })}
      scroll={false}
      replace
      className={`rounded-full border px-3 py-1 text-sm font-medium transition ${
        category === value ? "border-violet-200 bg-violet-50 text-violet-800" : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="seg">
          <Link href={href({ mine: null })} replace scroll={false} data-active={!mine} className="seg-item">
            Everyone
          </Link>
          <Link href={href({ mine: "1", person: null })} replace scroll={false} data-active={mine} className="seg-item">
            My tasks
          </Link>
        </div>
        <div className="relative min-w-40 flex-1 sm:max-w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks" className="input !pl-8" aria-label="Search tasks" />
        </div>
        {!mine && (
          <select value={sp.get("person") ?? ""} onChange={(e) => set({ person: e.target.value })} className="input !w-auto" aria-label="Person">
            <option value="">Anyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name || p.email}
              </option>
            ))}
          </select>
        )}
        <select value={sp.get("priority") ?? ""} onChange={(e) => set({ priority: e.target.value })} className="input !w-auto" aria-label="Priority">
          <option value="">Any priority</option>
          <option value="urgent,high">Urgent + high</option>
          {wf.prioritiesFor().map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-zinc-600">
          <input type="checkbox" checked={sp.get("done") === "1"} onChange={(e) => set({ done: e.target.checked ? "1" : null })} className="h-4 w-4 accent-violet-600" />
          All done tasks
        </label>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              set({ category: null, person: null, priority: null, q: null, done: null });
            }}
            className="btn-ghost btn-sm"
          >
            <X className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      </div>
      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {chip("All categories", null)}
          {categories.map((c) => chip(c, c))}
        </div>
      )}
    </div>
  );
}
