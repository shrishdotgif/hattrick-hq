import type { LucideIcon } from "lucide-react";

/** Friendly placeholder for lists with nothing in them yet. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  compact,
}: {
  icon: LucideIcon;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? "px-4 py-8" : "px-6 py-14"}`}>
      <div className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-white text-zinc-400 shadow-card ring-1 ring-zinc-200/80">
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <p className="text-sm font-semibold text-zinc-900">{title}</p>
      {children && <p className="mt-1 max-w-xs text-sm text-zinc-500">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
