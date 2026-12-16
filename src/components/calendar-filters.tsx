"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Client, Profile } from "@/lib/types";

export function CalendarFilters({
  clients,
  team,
  platforms = [],
  campaigns = [],
  showInternal = false,
  categories = [],
}: {
  clients?: Pick<Client, "id" | "name">[];
  team: Pick<Profile, "id" | "full_name" | "email">[];
  platforms?: string[];
  campaigns?: string[];
  /** Offer "Internal & ops" and "Client work only" in the client filter. */
  showInternal?: boolean;
  /** Internal categories, shown when only internal tasks are on the calendar. */
  categories?: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  function set(key: string, value: string) {
    const next = new URLSearchParams(sp.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`);
  }
  const sel = "input !w-auto min-w-0 flex-1 !py-1.5 sm:flex-none";
  return (
    <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
      {clients && (
        <select className={sel} value={sp.get("client") ?? ""} onChange={(e) => set("client", e.target.value)}>
          <option value="">{showInternal ? "All clients + internal" : "All my clients"}</option>
          {showInternal && <option value="internal">Internal &amp; ops</option>}
          {showInternal && <option value="clients">Client work only</option>}
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      <select className={sel} value={sp.get("assignee") ?? ""} onChange={(e) => set("assignee", e.target.value)}>
        <option value="">Anyone</option>
        <option value="me">Assigned to me</option>
        {team.map((p) => (
          <option key={p.id} value={p.id}>
            {p.full_name || p.email}
          </option>
        ))}
      </select>
      {categories.length > 0 && (
        <select className={sel} value={sp.get("category") ?? ""} onChange={(e) => set("category", e.target.value)}>
          <option value="">Any category</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      )}
      {platforms.length > 0 && sp.get("client") !== "internal" && (
        <select className={sel} value={sp.get("platform") ?? ""} onChange={(e) => set("platform", e.target.value)}>
          <option value="">Any platform</option>
          {platforms.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      )}
      {campaigns.length > 0 && sp.get("client") !== "internal" && (
        <select className={sel} value={sp.get("campaign") ?? ""} onChange={(e) => set("campaign", e.target.value)}>
          <option value="">Any campaign</option>
          {campaigns.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      )}
    </div>
  );
}
