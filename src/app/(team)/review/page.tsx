import Link from "next/link";
import { Suspense } from "react";
import { CheckCircle2, CornerUpLeft, Eye, ImageIcon, Play } from "lucide-react";
import { addDays, format } from "date-fns";
import { requireTeam, getMyClients, getTeam, getRoles, displayName } from "@/lib/auth";
import { canReview, canSeeInternal } from "@/lib/permissions";
import { fetchReviews, readReviewFilters, type ReviewItem, type ReviewTab } from "@/lib/reviews";
import { fmtDate, isOverdue, timeAgo } from "@/lib/dates";
import { ClientTag, InternalTag, PriorityBadge, StatusBadge } from "@/components/badges";
import { OpsStatusChip } from "@/components/ops/ops-bits";
import { EmptyState } from "@/components/empty-state";
import { ReviewFilters } from "@/components/review-filters";
import { ReviewApproveButton } from "@/components/review-approve";
import { TasksSwitcher } from "@/components/tasks-switcher";
import { Modal } from "@/components/modal";
import { OpsTaskView } from "@/components/ops/ops-task-view";
import type { Profile } from "@/lib/types";

const TABS: { key: ReviewTab; label: string }[] = [
  { key: "ready", label: "Ready" },
  { key: "upcoming", label: "Coming up" },
  { key: "reviewed", label: "Reviewed" },
];

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url">;

/** The Review tray: work waiting on my sign-off, kept out of My tasks. */
export default async function ReviewPage({ searchParams }: PageProps<"/review">) {
  const sp = await searchParams;
  const f = readReviewFilters(sp);
  const me = await requireTeam();
  const ops = canSeeInternal(me.role);
  const reviewer = canReview(me.role);

  if (!reviewer && f.reviewer === "me") {
    return (
      <div className="space-y-5">
        <h1 className="page-title">Review</h1>
        <EmptyState icon={Eye} title="Your role doesn't review tasks">
          An admin can turn on &ldquo;Review and sign off deliverables&rdquo; for your role in Team &amp; clients.
        </EmptyState>
      </div>
    );
  }

  const [items, readyMine, upcomingMine, clients, team, roles] = await Promise.all([
    fetchReviews(f, me.id, { ops }),
    f.tab === "ready" && f.reviewer === "me" ? null : fetchReviews({ tab: "ready", reviewer: "me" }, me.id, { ops }),
    fetchReviews({ ...f, tab: "upcoming" }, me.id, { ops }),
    getMyClients(),
    getTeam(),
    getRoles(),
  ]);
  const readyCount = (readyMine ?? items).length;
  const byId = new Map<string, Person>(team.map((p) => [p.id, p]));
  const reviewRoles = new Set(roles.filter((r) => canReview(r)).map((r) => r.id));
  const reviewers = roles.length ? team.filter((p) => p.role_id && reviewRoles.has(p.role_id)) : team;

  const tabHref = (t: ReviewTab) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "tab" && k !== "open") next.set(k, v);
    if (t !== "ready") next.set("tab", t);
    const qs = next.toString();
    return `/review${qs ? `?${qs}` : ""}`;
  };
  const openHref = (i: ReviewItem) => {
    if (i.kind === "task") return `/tasks/${i.id}`;
    // Internal & ops tasks open in a pop-up over the tray.
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "open") next.set(k, v);
    next.set("open", i.id);
    return `/review?${next.toString()}`;
  };
  const openId = typeof sp.open === "string" && /^[0-9a-f-]{36}$/i.test(sp.open) && ops ? sp.open : null;

  const forMe = f.reviewer === "me";
  const groups = f.tab === "ready" ? groupByDue(items) : [{ key: "all", label: "", tone: "", rows: items }];

  return (
    <div className="space-y-5">
      <Suspense>
        <TasksSwitcher reviews={readyCount} canReview={reviewer} />
      </Suspense>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Review</h1>
          <p className="page-subtitle">
            {forMe ? "Work waiting on your sign-off." : f.reviewer === "anyone" ? "Everyone's reviews." : `${displayName(byId.get(f.reviewer) as Profile | undefined)}'s reviews.`}{" "}
            {forMe && (
              <>
                <span className="font-medium text-violet-700">{readyCount} ready</span> · {upcomingMine.length} coming up
              </>
            )}
          </p>
        </div>
        <nav className="seg" aria-label="Review tabs">
          {TABS.map((t) => (
            <Link key={t.key} href={tabHref(t.key)} data-active={f.tab === t.key} className="seg-item">
              {t.label}
              {t.key === "ready" && forMe && <span className="text-xs text-zinc-400">{readyCount}</span>}
              {t.key === "upcoming" && <span className="text-xs text-zinc-400">{upcomingMine.length}</span>}
            </Link>
          ))}
        </nav>
      </div>
      <Suspense>
        <ReviewFilters clients={clients} reviewers={reviewers} submitters={team} showInternal={ops} tab={f.tab} />
      </Suspense>

      {items.length === 0 ? (
        <div className="card">
          <EmptyState icon={CheckCircle2} title={f.tab === "ready" ? "Nothing waiting on review" : f.tab === "upcoming" ? "Nothing coming up" : "Nothing reviewed in the last 30 days"}>
            {f.tab === "ready"
              ? "Tasks show up here when they're sent for internal review and you're one of the reviewers."
              : f.tab === "upcoming"
                ? "Tasks you'll review, while the work is still in progress."
                : "Tasks you approved or sent back show up here for 30 days."}
          </EmptyState>
        </div>
      ) : (
        groups.map(
          (g) =>
            g.rows.length > 0 && (
              <section key={g.key} className="space-y-2">
                {g.label && (
                  <h2 className={`eyebrow flex items-center gap-1.5 ${g.tone}`}>
                    {g.label} <span className="text-zinc-400">{g.rows.length}</span>
                  </h2>
                )}
                <ul className="space-y-2">
                  {g.rows.map((i) => (
                    <ReviewRow key={`${i.kind}-${i.id}`} i={i} tab={f.tab} byId={byId} meId={me.id} canAct={reviewer && i.reviewerIds.includes(me.id)} href={openHref(i)} />
                  ))}
                </ul>
              </section>
            ),
        )
      )}

      {openId && (
        <Modal fullPageHref={`/internal/${openId}`}>
          <OpsTaskView id={openId} me={me} />
        </Modal>
      )}
    </div>
  );
}

function groupByDue(items: ReviewItem[]) {
  const today = format(new Date(), "yyyy-MM-dd");
  const week = format(addDays(new Date(), 7), "yyyy-MM-dd");
  return [
    { key: "now", label: "Due today or overdue", tone: "!text-rose-600", rows: items.filter((i) => i.due && i.due <= today) },
    { key: "week", label: "This week", tone: "", rows: items.filter((i) => i.due && i.due > today && i.due <= week) },
    { key: "later", label: "Later or no deadline", tone: "", rows: items.filter((i) => !i.due || i.due > week) },
  ];
}

function ReviewRow({
  i,
  tab,
  byId,
  meId,
  canAct,
  href,
}: {
  i: ReviewItem;
  tab: ReviewTab;
  byId: Map<string, Person>;
  meId: string;
  canAct: boolean;
  href: string;
}) {
  const name = (id: string | null) => (id ? (id === meId ? "you" : displayName((byId.get(id) as Profile | undefined) ?? null)) : null);
  const approvedBy = i.decisions.filter((d) => d.decision === "approved" && d.reviewer_id !== meId);
  const late = isOverdue(i.due, i.status);
  const today = i.due === format(new Date(), "yyyy-MM-dd");
  const sentBy = name(i.sentBy);
  return (
    <li className="card relative flex flex-col gap-3 p-3 transition hover:border-zinc-300 sm:flex-row sm:items-center sm:gap-4 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Thumb i={i} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link href={href} scroll={false} className="truncate text-[15px] font-medium text-zinc-900 after:absolute after:inset-0 hover:text-brand-700">
              {i.title}
            </Link>
            {i.kind === "task" ? <StatusBadge status={i.status} /> : <OpsStatusChip status={i.status} />}
            {i.round > 1 && tab === "ready" && <span className="chip bg-zinc-50 text-zinc-500 ring-zinc-300/50">Round {i.round}</span>}
            {(i.priority === "urgent" || i.priority === "high") && <PriorityBadge priority={i.priority} />}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-500">
            {i.client ? <ClientTag client={i.client} /> : <InternalTag category={i.meta || null} />}
            {i.kind === "task" && i.meta && <span>{i.meta}</span>}
            {tab === "ready" && i.sentAt && (
              <span>
                Sent for review{sentBy ? <> by <b className="font-medium text-zinc-700">{sentBy}</b></> : null} · {timeAgo(i.sentAt)}
              </span>
            )}
            {tab === "upcoming" && <span>{i.workerIds.length ? `With ${i.workerIds.map(name).join(", ")}` : "Nobody assigned yet"}</span>}
            {tab === "reviewed" && i.myLast && (
              <span className={i.myLast.decision === "approved" ? "text-emerald-700" : "text-rose-700"}>
                {i.myLast.decision === "approved" ? "Approved" : (
                  <>
                    <CornerUpLeft className="mr-0.5 inline h-3 w-3" />
                    Sent back
                  </>
                )}{" "}
                {timeAgo(i.myLast.decided_at)}
              </span>
            )}
            {tab === "ready" && i.reviewerIds.length > 1 && (
              <span className="text-emerald-700">
                {approvedBy.length
                  ? `${approvedBy.map((d) => name(d.reviewer_id)).join(", ")} approved · ${approvedBy.length} of ${i.reviewerIds.length}`
                  : `0 of ${i.reviewerIds.length} approved`}
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="relative z-10 flex items-center gap-2 sm:shrink-0">
        <span className={`mr-1 whitespace-nowrap text-xs font-medium tabular-nums ${late ? "text-rose-600" : today ? "text-orange-600" : "text-zinc-500"} max-sm:flex-1`}>
          {i.due ? (late ? `Overdue · ${fmtDate(i.due)}` : today ? "Due today" : fmtDate(i.due, "EEE d MMM")) : "No deadline"}
        </span>
        {tab === "ready" && canAct ? (
          <>
            <Link href={href} scroll={false} className="btn-secondary btn-sm max-sm:flex-1 max-sm:!py-2">
              Review
            </Link>
            <span className="max-sm:flex-1">
              <ReviewApproveButton kind={i.kind} id={i.id} />
            </span>
          </>
        ) : (
          <Link href={href} scroll={false} className="btn-secondary btn-sm">
            Open
          </Link>
        )}
      </div>
    </li>
  );
}

function Thumb({ i }: { i: ReviewItem }) {
  return (
    <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-zinc-100 text-zinc-400 ring-1 ring-zinc-200/70">
      {i.thumb ? (
        i.thumb.kind !== "video" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/media/${i.thumb.versionId}${i.thumb.kind === "document" ? "?thumb=1" : ""}`}
            alt=""
            className={`h-full w-full ${i.thumb.kind === "document" ? "bg-white object-contain" : "object-cover"}`}
            loading="lazy"
          />
        ) : (
          <>
            <video src={`/api/media/${i.thumb.versionId}#t=0.5`} className="h-full w-full object-cover" preload="metadata" muted />
            <Play className="absolute h-3.5 w-3.5 fill-white text-white drop-shadow" />
          </>
        )
      ) : i.kind === "ops" ? (
        <Eye className="h-4 w-4 text-violet-400" />
      ) : (
        <ImageIcon className="h-4 w-4" />
      )}
    </span>
  );
}
