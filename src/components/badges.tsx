import { statusMeta, priorityMeta } from "@/lib/constants";
import type { Profile } from "@/lib/types";

/** forClient: the client portal, where "Client approved" is just "Approved". */
export function StatusBadge({ status, forClient = false }: { status: string; forClient?: boolean }) {
  const m = statusMeta(status);
  return (
    <span className={`chip ${m.color}`}>
      <span className={`chip-dot ${m.dot}`} />
      {forClient && status === "approved" ? "Approved" : m.label}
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

export function ClientDot({ color, className = "", style }: { color: string; className?: string; style?: React.CSSProperties }) {
  return (
    <span
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white ${className}`}
      style={{ background: color, boxShadow: `0 0 0 1px ${color}33`, ...style }}
    />
  );
}

type ClientLike = { id: string; name?: string; color: string; logo_key?: string | null };

/** Where a client's logo is served from. The file name in the query string changes with each upload, so browsers pick up a new logo straight away. */
export function clientLogoUrl(c: { id: string; logo_key?: string | null }) {
  if (!c.logo_key) return null;
  return `/api/client-logo/${c.id}?v=${encodeURIComponent(c.logo_key.split("/").pop() ?? "")}`;
}

/** The client's logo when it has one, otherwise its colour dot. */
export function ClientMark({ client, size = 10, className = "" }: { client: ClientLike; size?: number; className?: string }) {
  const src = clientLogoUrl(client);
  if (!src) return <ClientDot color={client.color} className={className} {...(size !== 10 ? { style: { width: size, height: size } } : {})} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={client.name ?? ""}
      width={size}
      height={size}
      className={`inline-block shrink-0 rounded-full bg-white object-cover ring-1 ring-black/5 ${className}`}
      style={{ width: size, height: size, boxShadow: `0 0 0 1.5px ${client.color}` }}
    />
  );
}

/** A larger rounded-square badge for page headers: the client's logo, or its initial on its colour. */
export function ClientAvatar({ client, size = 32 }: { client: ClientLike & { name: string }; size?: number }) {
  const src = clientLogoUrl(client);
  const radius = Math.round(size / 4);
  if (src)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={client.name}
        width={size}
        height={size}
        className="shrink-0 bg-white object-cover shadow-xs ring-1 ring-zinc-900/10"
        style={{ width: size, height: size, borderRadius: radius }}
      />
    );
  return (
    <span
      className="grid shrink-0 place-items-center font-semibold text-white shadow-xs"
      style={{ width: size, height: size, borderRadius: radius, background: client.color, fontSize: Math.round(size * 0.4) }}
    >
      {client.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function ClientTag({ client }: { client: ClientLike & { name: string } }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700">
      <ClientMark client={client} size={client.logo_key ? 16 : 10} />
      <span className="truncate">{client.name}</span>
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
export function TaskOwnerTag({ task }: { task: { internal?: boolean; category?: string | null; client: (ClientLike & { name: string }) | null } }) {
  if (task.internal) return <InternalTag category={task.category} />;
  return task.client ? <ClientTag client={task.client} /> : null;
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
    .split(/[^\p{L}\p{N}]+/u) // letters and digits only, so "Priya (Client)" is PC, not P(
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
  if (profile?.avatar_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={profile.avatar_url}
        alt={name}
        title={name}
        width={size}
        height={size}
        loading="lazy"
        className="inline-block shrink-0 rounded-full bg-white object-cover ring-1 ring-black/5"
        style={{ width: size, height: size }}
        referrerPolicy="no-referrer"
      />
    );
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
