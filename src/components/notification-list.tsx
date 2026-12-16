import Link from "next/link";
import type { Notification, Profile } from "@/lib/types";
import { plainBody } from "@/lib/mentions";
import { timeAgo } from "@/lib/dates";
import { Avatar } from "./badges";

const VERB: Record<string, string> = {
  mention: "mentioned you",
  assigned: "assigned you",
  review_requested: "asked you to review",
  client_comment: "commented on",
  client_decision: "responded on",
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
  if (!items.length) return <div className="card p-10 text-center text-sm text-zinc-500">You&apos;re all caught up.</div>;
  return (
    <div className="card divide-y divide-zinc-100">
      {items.map((n) => {
        const actor = n.actor_id ? actors.get(n.actor_id) : undefined;
        const name = actor ? actor.full_name || actor.email : "Someone";
        return (
          <Link
            key={n.id}
            href={`/n/${n.id}`}
            // Opening a notification marks it read, so it must not be fetched ahead of a click.
            prefetch={false}
            className={`flex gap-3 p-4 hover:bg-zinc-50 ${n.read_at ? "" : "bg-indigo-50/40"}`}>
            <Avatar profile={actor ?? null} size={30} />
            <div className="min-w-0 flex-1 text-sm">
              <div>
                <span className="font-medium">{name}</span> {VERB[n.type] ?? "updated"}{" "}
                {n.task_id && <span className="font-medium">{tasks.get(n.task_id) ?? "a task"}</span>}
                {!n.read_at && <span className="ml-2 inline-block h-2 w-2 rounded-full bg-indigo-600" />}
              </div>
              {n.message && n.type !== "assigned" && n.type !== "review_requested" && (
                <p className="mt-0.5 line-clamp-2 text-zinc-600">{plainBody(n.message)}</p>
              )}
              <div className="mt-0.5 text-xs text-zinc-400">{timeAgo(n.created_at)}</div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
