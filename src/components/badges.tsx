import { statusMeta, priorityMeta } from "@/lib/constants";
import type { Profile } from "@/lib/types";

export function StatusBadge({ status }: { status: string }) {
  const m = statusMeta(status);
  return (
    <span className={`chip ${m.color}`}>
      <span className={`chip-dot ${m.dot}`} />
      {m.label}
    </span>
  );
}

/** Signal-strength style bars, so priority reads at a glance without relying on colour alone. */
export function PriorityBars({ bars, className = "" }: { bars: number; className?: string }) {
  return (
    <span className={`inline-flex h-2.5 items-end gap-[2px] ${className}`} aria-hidden>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={`w-[3px] rounded-[1px] ${i <= bars ? "bg-current" : "bg-current opacity-20"}`} style={{ height: `${25 * i}%` }} />
      ))}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const m = priorityMeta(priority);
  return (
    <span className={`chip ${m.color}`}>
      <PriorityBars bars={m.bars} />
      {m.label}
    </span>
  );
}

export function ClientDot({ color, className = "" }: { color: string; className?: string }) {
  return (
    <span
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white ${className}`}
      style={{ background: color, boxShadow: `0 0 0 1px ${color}33` }}
    />
  );
}

export function ClientTag({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700">
      <ClientDot color={color} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** Colour of the Internal & ops space. */
export const INTERNAL_COLOR = "#7c3aed";

/** Shown where a client's name would be, for Internal & ops tasks. */
export function InternalTag({ category }: { category?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700">
      <ClientDot color={INTERNAL_COLOR} />
      Internal{category ? ` · ${category}` : ""}
    </span>
  );
}

/** A task's client, or Internal for internal tasks. */
export function TaskOwnerTag({ task }: { task: { internal?: boolean; category?: string | null; client: { name: string; color: string } | null } }) {
  if (task.internal) return <InternalTag category={task.category} />;
  return task.client ? <ClientTag name={task.client.name} color={task.client.color} /> : null;
}

// Deterministic, soft avatar colours so people are easy to tell apart.
const AVATAR_TONES = [
  "bg-indigo-100 text-indigo-700",
  "bg-rose-100 text-rose-700",
  "bg-amber-100 text-amber-800",
  "bg-emerald-100 text-emerald-700",
  "bg-sky-100 text-sky-700",
  "bg-violet-100 text-violet-700",
  "bg-teal-100 text-teal-700",
  "bg-orange-100 text-orange-700",
];
function tone(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

export function Avatar({ profile, size = 24 }: { profile: Pick<Profile, "full_name" | "email" | "avatar_url"> | null; size?: number }) {
  const name = profile ? profile.full_name || profile.email : "?";
  const initials = name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
  if (profile?.avatar_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={profile.avatar_url} alt={name} width={size} height={size} className="shrink-0 rounded-full ring-1 ring-black/5" style={{ width: size, height: size }} referrerPolicy="no-referrer" />;
  }
  return (
    <span
      title={name}
      className={`inline-grid shrink-0 place-items-center rounded-full font-semibold ring-1 ring-black/5 ${profile ? tone(profile.email) : "bg-zinc-100 text-zinc-500"}`}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38) }}
    >
      {initials}
    </span>
  );
}
