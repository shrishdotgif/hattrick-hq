import { CalendarClock, Repeat } from "lucide-react";
import { dueLabel, isOpsOverdue, opsStatusMeta, repeatLabel, type OpsTask } from "@/lib/ops";
import type { Profile } from "@/lib/types";
import { Avatar } from "@/components/badges";
import { optionColor } from "@/lib/constants";

/** Category name to the colour picked for it in Team & clients > Fields (null = automatic). */
export type CategoryColors = Record<string, string | null>;

/** An Internal & ops category, in the colour saved for it in the admin settings. */
export function CategoryChip({ label, colors, className = "" }: { label: string; colors?: CategoryColors; className?: string }) {
  return <span className={`rounded-full px-2 py-0.5 font-medium ${optionColor(label, colors?.[label])} ${className}`}>{label}</span>;
}

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url">;

export function OpsStatusChip({ status, className = "" }: { status: string; className?: string }) {
  const m = opsStatusMeta(status);
  return (
    <span className={`chip ${m.color} ${className}`}>
      <span className={`chip-dot ${m.dot}`} />
      {m.label}
    </span>
  );
}

export function DueChip({ task, withIcon = true }: { task: Pick<OpsTask, "due_date" | "status" | "repeat">; withIcon?: boolean }) {
  if (!task.due_date) return null;
  const late = isOpsOverdue(task);
  const label = dueLabel(task.due_date);
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${
        late ? "text-rose-600" : label === "Today" ? "text-amber-700" : "text-zinc-500"
      }`}
      title={task.repeat !== "none" ? repeatLabel(task.repeat) : undefined}
    >
      {withIcon && <CalendarClock className="h-3.5 w-3.5" />}
      {label}
      {task.repeat !== "none" && <Repeat className="h-3 w-3" aria-label={repeatLabel(task.repeat)} />}
    </span>
  );
}

/** Owner first, then helpers, overlapped. */
export function PeopleStack({ ids, people, size = 22, max = 3 }: { ids: string[]; people: Map<string, Person>; size?: number; max?: number }) {
  if (!ids.length) return null;
  const shown = ids.slice(0, max);
  return (
    <span className="flex items-center -space-x-1">
      {shown.map((id, i) => (
        <span key={id} className="relative rounded-full bg-white ring-2 ring-white" style={{ zIndex: shown.length - i }}>
          <Avatar profile={people.get(id) ?? null} size={size} />
        </span>
      ))}
      {ids.length > max && <span className="pl-2.5 text-xs font-medium text-zinc-500">+{ids.length - max}</span>}
    </span>
  );
}
