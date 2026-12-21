/** Hattrick HQ wordmark: three stacked bars (a hat-trick) in a brand tile. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <span
      className="inline-grid shrink-0 place-items-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-xs ring-1 ring-brand-800/30 ring-inset"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 16 16" fill="currentColor">
        <rect x="1.5" y="9" width="3.4" height="5.5" rx="1.2" opacity=".7" />
        <rect x="6.3" y="5.5" width="3.4" height="9" rx="1.2" opacity=".85" />
        <rect x="11.1" y="1.5" width="3.4" height="13" rx="1.2" />
      </svg>
    </span>
  );
}

/** What the workspace logo needs; the full Branding object fits. */
export type LogoBranding = { name: string; tagline?: string; showName?: boolean; logoUrl?: string | null };

/** The workspace's uploaded logo at this height (a wide logo keeps its shape), or the built-in mark. */
export function WorkspaceMark({ branding, size = 28 }: { branding?: LogoBranding; size?: number }) {
  if (!branding?.logoUrl) return <LogoMark size={size} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={branding.logoUrl} alt="" className="shrink-0 rounded-lg object-contain object-left" style={{ height: size, width: "auto", minWidth: size, maxWidth: size * 5 }} />
  );
}

/**
 * The sidebar / sign-in logo block: mark, name and subtitle. With "logo only" chosen it shows
 * just the uploaded image, as wide as it needs (for logos that already contain the name).
 */
export function Logo({ branding, sub }: { branding?: LogoBranding; sub?: string }) {
  const name = branding?.name ?? "Hattrick HQ";
  if (branding?.logoUrl && branding.showName === false) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={branding.logoUrl} alt={name} className="block h-9 w-auto max-w-full object-contain object-left" />
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <WorkspaceMark branding={branding} />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[15px] font-semibold tracking-tight text-zinc-950">{name}</span>
        {sub && <span className="block truncate text-[11px] text-zinc-500">{sub}</span>}
      </span>
    </span>
  );
}
