"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

export function NavLink({ href, children, exact }: { href: string; children: React.ReactNode; exact?: boolean }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const [path, query] = href.split("?");
  let active = exact ? pathname === path : pathname === path || pathname.startsWith(path + "/");
  if (active && query) active = new URLSearchParams(query).toString() === new URLSearchParams(sp.toString()).toString();
  else if (active && path === "/tasks" && sp.get("assignee") === "me") active = false;
  return (
    <Link
      href={href}
      className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm ${
        active ? "bg-zinc-900 font-medium text-white" : "text-zinc-700 hover:bg-zinc-100"
      }`}
    >
      {children}
    </Link>
  );
}
