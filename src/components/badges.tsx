import { statusMeta, priorityMeta } from "@/lib/constants";
import type { Profile } from "@/lib/types";

export function StatusBadge({ status }: { status: string }) {
  const m = statusMeta(status);
  return <span className={`chip ${m.color}`}>{m.label}</span>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  const m = priorityMeta(priority);
  return <span className={`chip ${m.color}`}>{m.label}</span>;
}

export function ClientDot({ color, className = "", style }: { color: string; className?: string; style?: React.CSSProperties }) {
  return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${className}`} style={{ background: color, ...style }} />;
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
      className={`inline-block shrink-0 rounded-full bg-white object-cover ${className}`}
      style={{ width: size, height: size, boxShadow: `0 0 0 1.5px ${client.color}` }}
    />
  );
}

export function ClientTag({ client }: { client: ClientLike & { name: string } }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-700">
      <ClientMark client={client} size={client.logo_key ? 16 : 10} />
      {client.name}
    </span>
  );
}

/** Colour of the Internal & ops space. */
export const INTERNAL_COLOR = "#7c3aed";

/** Shown where a client's name would be, for Internal & ops tasks. */
export function InternalTag({ category }: { category?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-violet-700">
      <ClientDot color={INTERNAL_COLOR} />
      Internal{category ? ` · ${category}` : ""}
    </span>
  );
}

/** A task's client, or Internal for internal tasks. */
export function TaskOwnerTag({ task }: { task: { internal?: boolean; category?: string | null; client: ClientLike & { name: string } | null } }) {
  if (task.internal) return <InternalTag category={task.category} />;
  return task.client ? <ClientTag client={task.client} /> : null;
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
    return <img src={profile.avatar_url} alt={name} width={size} height={size} className="shrink-0 rounded-full" style={{ width: size, height: size }} referrerPolicy="no-referrer" />;
  }
  return (
    <span
      title={name}
      className="inline-grid shrink-0 place-items-center rounded-full bg-zinc-200 font-medium text-zinc-700"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {initials}
    </span>
  );
}
