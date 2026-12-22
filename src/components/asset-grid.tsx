import Link from "next/link";
import { Download, FileText, ImageIcon, MessageCircle, Play } from "lucide-react";
import type { Asset, AssetVersion } from "@/lib/types";

const STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  in_review: { label: "In review", cls: "bg-white/90 text-zinc-800", dot: "bg-amber-500" },
  changes_requested: { label: "Changes requested", cls: "bg-white/90 text-rose-700", dot: "bg-rose-500" },
  approved: { label: "Approved", cls: "bg-white/90 text-emerald-700", dot: "bg-emerald-500" },
};

export function AssetStatusChip({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.in_review;
  return (
    <span className={`chip shadow-xs ring-black/5 backdrop-blur ${s.cls}`}>
      <span className={`chip-dot ${s.dot}`} />
      {s.label}
    </span>
  );
}

export function AssetGrid({
  assets,
  hrefBase,
  commentCounts,
  canDownload = false,
}: {
  assets: (Asset & { latest: AssetVersion | null; versions: number })[];
  hrefBase: string;
  commentCounts: Record<string, number>;
  /** Show a button on each tile that saves its latest version. */
  canDownload?: boolean;
}) {
  if (assets.length === 0)
    return (
      <div className="flex items-center gap-3 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-500 ring-1 ring-zinc-200/60 ring-inset">
        <ImageIcon className="h-4 w-4 text-zinc-400" /> No creative uploaded yet.
      </div>
    );
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
      {assets.map((a) => (
        <div key={a.id} className="relative">
          <Link
            href={`${hrefBase}${a.id}`}
            className="group block overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-xs transition hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-pop"
          >
            <div className="relative aspect-square overflow-hidden bg-zinc-100">
              {a.latest &&
                (a.kind === "document" ? (
                  <DocumentCover versionId={a.latest.id} hasCover={!!a.latest.thumb_key} title={a.title} />
                ) : a.kind === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/media/${a.latest.id}`} alt={a.title} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" loading="lazy" />
                ) : (
                  <video src={`/api/media/${a.latest.id}#t=0.5`} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" preload="metadata" muted />
                ))}
              <div className="absolute left-2 top-2 flex gap-1">
                <AssetStatusChip status={a.status} />
              </div>
              {a.kind === "document" && (
                <span className="absolute bottom-2 right-2 rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-xs">
                  PDF{a.latest?.page_count ? ` · ${a.latest.page_count} ${a.latest.page_count === 1 ? "page" : "pages"}` : ""}
                </span>
              )}
              {a.kind === "video" && (
                <span className="absolute inset-0 grid place-items-center">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-black/50 text-white ring-1 ring-white/30 backdrop-blur transition group-hover:scale-110 group-hover:bg-black/60">
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 px-3 py-2.5 text-xs">
              <span className="truncate font-medium text-zinc-900">{a.title}</span>
              <span className="ml-auto shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-600 tabular-nums">v{a.versions}</span>
              {!!commentCounts[a.id] && (
                <span className="inline-flex shrink-0 items-center gap-0.5 text-zinc-500 tabular-nums">
                  <MessageCircle className="h-3.5 w-3.5" /> {commentCounts[a.id]}
                </span>
              )}
            </div>
          </Link>
          {/* Beside the link, not inside it: a link can't hold another link. */}
          {canDownload && a.latest && (
            <a
              href={`/api/media/${a.latest.id}?download=1`}
              className="absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-lg bg-white/90 text-zinc-700 shadow-xs ring-1 ring-black/5 backdrop-blur transition hover:bg-white hover:text-zinc-900"
              aria-label={`Download ${a.title}`}
              title="Download latest version"
              download
            >
              <Download className="h-4 w-4" />
            </a>
          )}
        </div>
      ))}
    </div>
  );
}

/** A PDF's tile: page 1 on a sheet, or a plain file icon when there's no picture of it. */
function DocumentCover({ versionId, hasCover, title }: { versionId: string; hasCover: boolean; title: string }) {
  return (
    <div className="grid h-full w-full place-items-center bg-zinc-100 p-5 transition duration-300 group-hover:scale-[1.03]">
      {hasCover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/media/${versionId}?thumb=1`}
          alt={title}
          className="max-h-full max-w-full rounded-sm bg-white object-contain shadow-[0_6px_18px_-6px_rgb(16_24_40/0.35)] ring-1 ring-black/5"
          loading="lazy"
        />
      ) : (
        <span className="grid h-16 w-14 place-items-center rounded-md bg-white text-rose-600 shadow-xs ring-1 ring-zinc-200">
          <FileText className="h-7 w-7" />
        </span>
      )}
    </div>
  );
}
