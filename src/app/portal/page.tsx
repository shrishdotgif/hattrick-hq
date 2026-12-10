import Link from "next/link";
import { Suspense } from "react";
import { format } from "date-fns";
import { getMe, getMyClients } from "@/lib/auth";
import { fetchTasks, fetchTasksInRange } from "@/lib/queries";
import { monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { StatusBadge } from "@/components/badges";
import { fmtDate } from "@/lib/dates";

export default async function PortalHome({ searchParams }: PageProps<"/portal">) {
  const me = await getMe();
  const sp = await searchParams;
  const m = typeof sp.m === "string" ? sp.m : undefined;
  const clients = await getMyClients();
  const { base, from, to } = monthRange(m);
  const [tasks, awaiting] = await Promise.all([
    fetchTasksInRange("publish_date", from, to, { clientVisibleOnly: true }),
    fetchTasks({ status: "client_review", sort: "publish" }, me.id, { clientVisibleOnly: true }),
  ]);
  return (
    <div className="space-y-8">
      {awaiting.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Waiting for your review ({awaiting.length})</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {awaiting.map((t) => (
              <Link key={t.id} href={`/portal/posts/${t.id}`} className="card p-4 hover:border-zinc-400">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{t.title}</span>
                  <StatusBadge status={t.status} />
                </div>
                <div className="mt-1 text-xs text-zinc-500">
                  {[t.platform, t.content_type, t.publish_date && `Publishes ${fmtDate(t.publish_date, "EEE d MMM")}`]
                    .filter(Boolean)
                    .join(" · ")}
                  {clients.length > 1 && t.client && ` · ${t.client.name}`}
                </div>
                {t.caption && <p className="mt-2 line-clamp-3 text-sm text-zinc-700">{t.caption}</p>}
              </Link>
            ))}
          </div>
        </section>
      )}
      <section>
        <h2 className="mb-3 font-semibold">Content calendar</h2>
        <Suspense>
          <Calendar
            month={format(base, "yyyy-MM")}
            field="publish"
            fields={["publish"]}
            linkBase="/portal/posts/"
            canDrag={false}
            showClient={clients.length > 1}
            tasks={tasks.map((t) => ({
              id: t.id,
              title: t.title,
              status: t.status,
              priority: t.priority,
              platform: t.platform,
              content_type: t.content_type,
              date: t.publish_date!,
              client: t.client,
            }))}
          />
        </Suspense>
      </section>
    </div>
  );
}
