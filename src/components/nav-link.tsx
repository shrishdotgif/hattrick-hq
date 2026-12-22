"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

function useActive(href: string, exact?: boolean) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const [path, query] = href.split("?");
  let active = exact ? pathname === path : pathname === path || pathname.startsWith(path + "/");
  if (active && query) active = new URLSearchParams(query).toString() === new URLSearchParams(sp.toString()).toString();
  else if (active && path === "/tasks" && sp.get("assignee") === "me") active = false;
  return active;
}

export function NavLink({ href, children, exact }: { href: string; children: React.ReactNode; exact?: boolean }) {
  const active = useActive(href, exact);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 ${
        active
          ? "bg-zinc-900/[0.06] font-semibold text-zinc-950 [&>svg]:text-brand-600"
          : "font-medium text-zinc-600 hover:bg-zinc-900/[0.04] hover:text-zinc-900 [&>svg]:text-zinc-400 hover:[&>svg]:text-zinc-600"
      }`}
    >
      {children}
    </Link>
  );
}

/** Client portal header link. On phones only the icon shows. */
export function PortalLink({ href, label, exact, children }: { href: string; label: string; exact?: boolean; children: React.ReactNode }) {
  const active = useActive(href, exact);
  return (
    <Link href={href} aria-label={label} aria-current={active ? "page" : undefined} className={`btn-ghost [&>svg]:h-4 [&>svg]:w-4 ${active ? "bg-zinc-100 !text-zinc-900" : ""}`}>
      {children} <span className="hidden sm:inline">{label}</span>
    </Link>
  );
}

/** Bottom tab bar item on phones. */
export function TabLink({
  href,
  children,
  exact,
  label,
  alsoActive,
}: {
  href: string;
  children: React.ReactNode;
  exact?: boolean;
  label: string;
  /** Another page that belongs to this tab (Tasks: the Review tray). */
  alsoActive?: string;
}) {
  const pathname = usePathname();
  const active = useActive(href, exact) || (!!alsoActive && pathname.startsWith(alsoActive));
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition [&>svg]:h-5 [&>svg]:w-5 ${
        active ? "text-brand-600" : "text-zinc-500"
      }`}
    >
      {children}
      {label}
    </Link>
  );
}
