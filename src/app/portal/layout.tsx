import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe, getMyClients, displayName } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/misc";
import { ClientDot } from "@/components/badges";

export default async function PortalLayout({ children }: LayoutProps<"/portal">) {
  const me = await getMe();
  if (me.kind !== "client") redirect("/");
  const clients = await getMyClients();
  const supabase = await createClient();
  const { count: unread } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", me.id)
    .is("read_at", null);
  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link href="/portal" className="flex items-center gap-2 font-semibold">
            {clients.length === 1 && <ClientDot color={clients[0].color} />}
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
