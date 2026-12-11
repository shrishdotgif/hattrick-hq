import Link from "next/link";
import { Suspense } from "react";
import { format } from "date-fns";
import { getMe, getMyClients, displayName } from "@/lib/auth";
import { fetchTasks, fetchTasksInRange } from "@/lib/queries";
import { monthRange } from "@/lib/calendar";
import { Calendar } from "@/components/calendar";
import { StatusBadge } from "@/components/badges";
import { fmtDate } from "@/lib/dates";
import { ArrowRight, CalendarClock, CheckCircle2 } from "lucide-react";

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
    <div className="space-y-10">
      <div>
        <h1 className="page-title">Hi {displayName(me).split(" ")[0]}</h1>
        <p className="page-subtitle">
          {awaiting.length > 0
            ? `${awaiting.length} ${awaiting.length === 1 ? "post needs" : "posts need"} your review.`
            : "Here's everything we have planned for you."}
        </p>
      </div>
      {awaiting.length > 0 ? (
        <section>
          <h2 className="section-title mb-3 flex items-center gap-2">
            Waiting for your review <span className="count bg-amber-100 text-amber-800">{awaiting.length}</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {awaiting.map((t) => (
              <Link key={t.id} href={`/portal/posts/${t.id}`} className="card group flex flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-pop">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-zinc-900">{t.title}</span>
                  <StatusBadge status={t.status} />
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-500">
                  <CalendarClock className="h-3.5 w-3.5" />
                  {[t.platform, t.content_type, t.publish_date && `Publishes ${fmtDate(t.publish_date, "EEE d MMM")}`]
                    .filter(Boolean)
                    .join(" · ")}
                  {clients.length > 1 && t.client && ` · ${t.client.name}`}
                </div>
                {t.caption && <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-zinc-700">{t.caption}</p>}
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-600">
                  Review post <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> You&apos;re all caught up. Nothing is waiting for your review.
        </div>
      )}
      <section>
        <h2 className="section-title mb-3">Content calendar</h2>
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
