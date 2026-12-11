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

export function Logo({ sub }: { sub?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight text-zinc-950">Hattrick HQ</span>
        {sub && <span className="block text-[11px] text-zinc-500">{sub}</span>}
      </span>
    </span>
  );
}
