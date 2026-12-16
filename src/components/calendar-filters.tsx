"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Client, Profile } from "@/lib/types";

export function CalendarFilters({
  clients,
  team,
  platforms = [],
  campaigns = [],
}: {
  clients?: Pick<Client, "id" | "name">[];
  team: Pick<Profile, "id" | "full_name" | "email">[];
  platforms?: string[];
  campaigns?: string[];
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
  const sel = "input !w-auto !py-1.5 pr-8";
  return (
    <div className="flex flex-wrap gap-2">
      {clients && (
        <select className={sel} value={sp.get("client") ?? ""} onChange={(e) => set("client", e.target.value)}>
          <option value="">All my clients</option>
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
      {platforms.length > 0 && (
        <select className={sel} value={sp.get("platform") ?? ""} onChange={(e) => set("platform", e.target.value)}>
          <option value="">Any platform</option>
          {platforms.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      )}
      {campaigns.length > 0 && (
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
