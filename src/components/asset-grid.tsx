import Link from "next/link";
import type { Asset, AssetVersion } from "@/lib/types";

const STATUS: Record<string, { label: string; cls: string }> = {
  in_review: { label: "In review", cls: "bg-zinc-900/70 text-white" },
  changes_requested: { label: "Changes requested", cls: "bg-red-600 text-white" },
  approved: { label: "Approved", cls: "bg-emerald-600 text-white" },
};

export function AssetStatusChip({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.in_review;
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
}

export function AssetGrid({
  assets,
  hrefBase,
  commentCounts,
}: {
  assets: (Asset & { latest: AssetVersion | null; versions: number })[];
  hrefBase: string;
  commentCounts: Record<string, number>;
}) {
  if (assets.length === 0) return <p className="text-sm text-zinc-400">No assets yet.</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {assets.map((a) => (
        <Link key={a.id} href={`${hrefBase}${a.id}`} className="group overflow-hidden rounded-xl border border-zinc-200 bg-white hover:border-zinc-400">
          <div className="relative aspect-square bg-zinc-100">
            {a.latest &&
              (a.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/media/${a.latest.id}`} alt={a.title} className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <video src={`/api/media/${a.latest.id}#t=0.5`} className="h-full w-full object-cover" preload="metadata" muted />
              ))}
            <div className="absolute left-2 top-2 flex gap-1">
              <AssetStatusChip status={a.status} />
            </div>
            {a.kind === "video" && (
              <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">▶ Video</span>
            )}
          </div>
          <div className="flex items-center gap-2 p-2.5 text-xs">
            <span className="truncate font-medium">{a.title}</span>
            <span className="ml-auto shrink-0 text-zinc-500">v{a.versions}</span>
            {!!commentCounts[a.id] && <span className="shrink-0 text-zinc-500">💬 {commentCounts[a.id]}</span>}
          </div>
        </Link>
      ))}
    </div>
  );
}
