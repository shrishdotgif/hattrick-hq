import Link from "next/link";
import { AtSign, BellOff, Eye, CheckCircle2, MessageSquare, Paperclip, UserPlus } from "lucide-react";
import type { Notification, Profile } from "@/lib/types";
import { plainBody } from "@/lib/mentions";
import { timeAgo } from "@/lib/dates";
import { Avatar } from "./badges";
import { EmptyState } from "./empty-state";

const VERB: Record<string, string> = {
  mention: "mentioned you on",
  assigned: "assigned you",
  review_requested: "asked you to review",
  review_ready: "sent you for review",
  review_decision: "reviewed",
  client_comment: "commented on",
  client_files: "added files to",
  client_decision: "responded on",
};

const TYPE_ICON: Record<string, { icon: typeof AtSign; cls: string }> = {
  mention: { icon: AtSign, cls: "bg-brand-600" },
  assigned: { icon: UserPlus, cls: "bg-sky-500" },
  review_requested: { icon: Eye, cls: "bg-violet-500" },
  review_ready: { icon: Eye, cls: "bg-violet-500" },
  review_decision: { icon: CheckCircle2, cls: "bg-violet-500" },
  client_comment: { icon: MessageSquare, cls: "bg-amber-500" },
  client_files: { icon: Paperclip, cls: "bg-amber-500" },
  client_decision: { icon: CheckCircle2, cls: "bg-emerald-500" },
};

export function NotificationList({
  items,
  actors,
  tasks,
}: {
  items: Notification[];
  actors: Map<string, Profile>;
  tasks: Map<string, string>;
}) {
  if (!items.length)
    return (
      <div className="card">
        <EmptyState icon={BellOff} title="You're all caught up">
          Mentions, assignments and client replies will show up here.
        </EmptyState>
      </div>
    );
  return (
    <ul className="card divide-y divide-zinc-100 overflow-hidden">
      {items.map((n) => {
        const actor = n.actor_id ? actors.get(n.actor_id) : undefined;
        const name = actor ? actor.full_name || actor.email : "Someone";
        const t = TYPE_ICON[n.type];
        return (
          <li key={n.id}>
            <Link
              href={`/n/${n.id}`}
              // Opening a notification marks it read, so it must not be fetched ahead of a click.
              prefetch={false}
              className={`relative flex gap-3.5 px-4 py-4 transition hover:bg-zinc-50 sm:px-5 ${n.read_at ? "" : "bg-brand-50/40"}`}>
              {!n.read_at && <span className="absolute inset-y-0 left-0 w-0.5 bg-brand-600" />}
              <span className="relative h-fit shrink-0">
                <Avatar profile={actor ?? null} size={36} />
                {t && (
                  <span className={`absolute -bottom-1 -right-1 grid h-[18px] w-[18px] place-items-center rounded-full text-white ring-2 ring-white ${t.cls}`}>
                    <t.icon className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                )}
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <div className="text-zinc-600">
                  <span className="font-semibold text-zinc-900">{name}</span> {VERB[n.type] ?? "updated"}{" "}
                  {(n.task_id ?? n.ops_task_id ?? n.client_id) && (
                    <span className="font-semibold text-zinc-900">{tasks.get((n.task_id ?? n.ops_task_id ?? n.client_id)!) ?? "a task"}</span>
                  )}
                </div>
                {n.message && n.type !== "assigned" && n.type !== "review_requested" && n.type !== "review_ready" && (
                  <p className="mt-1.5 line-clamp-2 rounded-lg bg-white px-3 py-2 text-zinc-700 ring-1 ring-zinc-200/80">{plainBody(n.message)}</p>
                )}
                <div className="mt-1.5 text-xs text-zinc-400">{timeAgo(n.created_at)}</div>
              </div>
              {!n.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
