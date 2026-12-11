"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Client, Profile } from "@/lib/types";

export function CalendarFilters({
  clients,
  team,
}: {
  clients?: Pick<Client, "id" | "name">[];
  team: Pick<Profile, "id" | "full_name" | "email">[];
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
    <div className="flex w-full gap-2 sm:w-auto">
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
    </div>
  );
}
