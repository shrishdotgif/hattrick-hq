import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe, getMyClients, getUnreadCount, displayName } from "@/lib/auth";
import { signOut } from "@/app/actions/misc";
import { ClientMark } from "@/components/badges";

export default async function PortalLayout({ children }: LayoutProps<"/portal">) {
  const [me, clients, unread] = await Promise.all([getMe(), getMyClients(), getUnreadCount()]);
  if (me.kind !== "client") redirect("/");
  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link href="/portal" className="flex items-center gap-2 font-semibold">
            {clients.length === 1 && <ClientMark client={clients[0]} size={clients[0].logo_key ? 28 : 10} />}
            {clients.length === 1 ? clients[0].name : "Your content"}
            <span className="font-normal text-zinc-400">× Hattrick</span>
          </Link>
          <nav className="ml-auto flex items-center gap-1 text-sm">
            <Link href="/portal" className="btn-ghost">
              Calendar
            </Link>
            <Link href="/portal/notifications" className="btn-ghost">
              Notifications{unread ? <span className="rounded-full bg-red-500 px-1.5 text-xs text-white">{unread}</span> : null}
            </Link>
            <span className="hidden px-2 text-zinc-500 sm:inline">{displayName(me)}</span>
            <form action={signOut}>
              <button className="btn-ghost">Sign out</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 md:p-8">{children}</main>
    </div>
  );
}
