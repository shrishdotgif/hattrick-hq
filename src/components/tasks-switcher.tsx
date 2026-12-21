"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/** Phones: Mine · Review · All at the top of the Tasks tab (the sidebar has these on desktop). */
export function TasksSwitcher({ reviews, canReview }: { reviews: number; canReview: boolean }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const current = pathname.startsWith("/review") ? "review" : sp.get("assignee") === "me" ? "mine" : "all";
  const items = [
    { key: "mine", href: "/tasks?assignee=me", label: "Mine" },
    ...(canReview ? [{ key: "review", href: "/review", label: "Review" }] : []),
    { key: "all", href: "/tasks", label: "All" },
  ];
  return (
    <nav className="seg flex w-full md:hidden" aria-label="Task lists">
      {items.map((i) => (
        <Link key={i.key} href={i.href} data-active={current === i.key} className="seg-item flex-1 justify-center">
          {i.label}
          {i.key === "review" && reviews > 0 && (
            <span className="rounded-full bg-violet-600 px-1.5 text-[11px] font-semibold tabular-nums text-white">{reviews}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
