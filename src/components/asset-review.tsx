"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteAsset, renameAsset, setAssetStatus } from "@/app/actions/assets";
import type { Asset, AssetVersion, Comment, Profile, Stroke } from "@/lib/types";
import { fmtTimecode } from "@/lib/dates";
import { CommentItem, Composer } from "./comment-thread";
import { AssetStatusChip } from "./asset-grid";
import { AssetUploader } from "./asset-uploader";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Download, Pause, Pencil, Play, StepBack, StepForward, Trash2 } from "lucide-react";
import { PageStrip, PdfPage, usePdf } from "./pdf-viewer";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role" | "kind">;
type Point = { x: number; y: number };

const PEN_COLORS = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#ffffff"];

export function AssetReview({
  asset,
  versions,
  version,
  comments,
  people,
  me,
  taskId,
  taskTitle,
  backHref,
  isTeam,
  preview = false,
  canUpload = true,
  canApprove = true,
}: {
  asset: Asset;
  versions: AssetVersion[];
  version: AssetVersion;
  comments: Comment[];
  people: Person[];
  me: Pick<Profile, "id" | "kind"> & { role?: Profile["role"] };
  taskId: string;
  taskTitle: string;
  backHref: string;
  isTeam: boolean;
  /** Client-view preview: read-only, no feedback box or approve buttons. */
  preview?: boolean;
  /** Team member's role allows uploading, renaming and deleting files. */
  canUpload?: boolean;
  /** Team member's role allows approving files. */
  canApprove?: boolean;
}) {
  const router = useRouter();
  const isVideo = asset.kind === "video";
  const isDoc = asset.kind === "document";
  const fps = Number(version.fps) || 30;
  const src = `/api/media/${version.id}`;

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const [tab, setTab] = useState<"internal" | "client">(isTeam ? "internal" : "client");
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pin, setPin] = useState<Point | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [drawMode, setDrawMode] = useState(false);
  const [pen, setPen] = useState(PEN_COLORS[0]);
  const [attachFrame, setAttachFrame] = useState(true);
  const [showResolved, setShowResolved] = useState(false);
  const drawing = useRef<Stroke | null>(null);

  // ---- PDF pages ----
  const pdf = usePdf(isDoc ? src : "");
  const doc = isDoc ? pdf.doc : null;
  const pageCount = doc?.numPages ?? version.page_count ?? 0;
  const [pageRaw, setPageRaw] = useState(1);
  // A new version can have fewer pages.
  const page = Math.max(1, Math.min(pageRaw, pageCount || pageRaw));
  const [zoom, setZoom] = useState(1);
  const [attachPage, setAttachPage] = useState(true);
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 600, h: 600 });
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !isDoc) return;
    // Desktop: fit the page into the grey box. Phones: the box grows to the page, which may be
    // up to about two thirds of the screen tall, so wide slides don't sit in a tall empty box.
    const wide = window.matchMedia("(min-width: 1024px)");
    const measure = () =>
      setBox({
        w: Math.max(120, el.clientWidth - 32),
        h: Math.max(160, wide.matches ? el.clientHeight - 32 : window.innerHeight * 0.66 - 32),
      });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [isDoc]);

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const frame = Math.floor(time * fps + 1e-3);

  const versionComments = comments.filter((c) => c.asset_version_id === version.id);
  const tabComments = versionComments.filter((c) => c.visibility === tab);
  const roots = tabComments
    .filter((c) => !c.parent_id && (showResolved || !c.resolved))
    .sort(
      (a, b) =>
        (isDoc ? (a.page ?? 0) - (b.page ?? 0) : 0) || (a.timecode ?? -1) - (b.timecode ?? -1) || a.created_at.localeCompare(b.created_at),
    );
  const replies = (id: string) => tabComments.filter((c) => c.parent_id === id);
  const active = versionComments.find((c) => c.id === activeId) ?? null;
  const mentionable = people.filter((p) => p.id !== me.id && (tab === "client" || p.kind === "team"));
  const otherVersionCount = comments.filter((c) => c.asset_version_id !== version.id && !c.parent_id).length;

  // ---- video time tracking (frame accurate where the browser supports it) ----
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let handle = 0;
    let raf = 0;
    const tick = () => setTime(v.currentTime);
    type RVFC = HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
      cancelVideoFrameCallback?: (h: number) => void;
    };
    const vv = v as RVFC;
    if (vv.requestVideoFrameCallback) {
      const loop = (_: number, meta: { mediaTime: number }) => {
        setTime(meta.mediaTime);
        handle = vv.requestVideoFrameCallback!(loop);
      };
      handle = vv.requestVideoFrameCallback(loop);
    } else {
      const loop = () => {
        tick();
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }
    v.addEventListener("seeked", tick);
    return () => {
      if (vv.cancelVideoFrameCallback && handle) vv.cancelVideoFrameCallback(handle);
      cancelAnimationFrame(raf);
      v.removeEventListener("seeked", tick);
    };
  }, [version.id]);

  // While a seek is in flight, currentTime can lag; remember where we are heading.
  const targetFrame = useRef(0);
  const currentFrame = useCallback(() => {
    const v = videoRef.current;
    if (!v) return 0;
    return v.seeking ? targetFrame.current : Math.floor(v.currentTime * fps + 1e-3);
  }, [fps]);

  const seekFrame = useCallback(
    (f: number) => {
      const v = videoRef.current;
      if (!v || !Number.isFinite(v.duration)) return;
      v.pause();
      const max = Math.max(0, Math.floor((v.duration || 0) * fps) - 1);
      const target = Math.min(Math.max(0, f), max);
      targetFrame.current = target;
      v.currentTime = (target + 0.5) / fps; // land in the middle of the frame
    },
    [fps],
  );

  function clearDraft() {
    setPin(null);
    setStrokes([]);
    setDrawMode(false);
  }

  function goToPage(n: number) {
    const target = Math.min(Math.max(1, n), Math.max(1, pageCount));
    if (target === page) return;
    clearDraft();
    setActiveId(null);
    setPageRaw(target);
  }

  // keyboard for PDFs: arrows / page keys flip pages
  useEffect(() => {
    if (!isDoc) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "SELECT" || t.isContentEditable) return;
      if (!boxRef.current?.checkVisibility()) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        goToPage(page + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        goToPage(page - 1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // keyboard: space play/pause, arrows step a frame (shift = 1 second)
  useEffect(() => {
    if (!isVideo) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "SELECT") return;
      const v = videoRef.current;
      // Next keeps recently visited pages mounted but hidden; only react when this player is on screen.
      if (!v || !v.checkVisibility()) return;
      if (e.key === " ") {
        e.preventDefault();
        if (v.paused) {
          clearDraft();
          setActiveId(null);
          v.play();
        } else v.pause();
      } else if (e.key === "ArrowRight" || e.key === ".") {
        e.preventDefault();
        seekFrame(currentFrame() + (e.shiftKey ? Math.round(fps) : 1));
      } else if (e.key === "ArrowLeft" || e.key === ",") {
        e.preventDefault();
        seekFrame(currentFrame() - (e.shiftKey ? Math.round(fps) : 1));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
     
  }, [isVideo, fps, seekFrame, currentFrame]);

  // ---- canvas rendering of strokes (draft or active comment) ----
  const activeDrawing = active?.drawing;
  const shownPin = pin ?? (active && active.pos_x != null ? { x: Number(active.pos_x), y: Number(active.pos_y) } : null);

  useEffect(() => {
    const c = canvasRef.current;
    const stage = stageRef.current;
    if (!c || !stage) return;
    const shownStrokes = strokes.length || drawMode ? strokes : (activeDrawing ?? []);
    const draw = () => {
      const r = stage.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      c.width = r.width * dpr;
      c.height = r.height * dpr;
      const ctx = c.getContext("2d")!;
      ctx.scale(dpr, dpr);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = 3;
      for (const s of shownStrokes) {
        ctx.strokeStyle = s.color;
        ctx.beginPath();
        s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * r.width, y * r.height) : ctx.moveTo(x * r.width, y * r.height)));
        ctx.stroke();
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [strokes, drawMode, activeDrawing]);

  function rel(e: React.PointerEvent): [number, number] {
    const r = stageRef.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  }

  function onPointerDown(e: React.PointerEvent) {
    videoRef.current?.pause();
    setActiveId(null);
    if (drawMode) {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      drawing.current = { color: pen, points: [rel(e)] };
      setStrokes((s) => [...s, drawing.current!]);
    } else {
      const [x, y] = rel(e);
      setPin({ x, y });
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drawMode || !drawing.current) return;
    drawing.current.points.push(rel(e));
    setStrokes((s) => [...s.slice(0, -1), { ...drawing.current! }]);
  }
  function onPointerUp() {
    drawing.current = null;
  }

  function focusComment(c: Comment) {
    clearDraft();
    setActiveId(c.id);
    if (isDoc && c.page) setPageRaw(Math.min(c.page, Math.max(1, pageCount)));
    if (isVideo && c.timecode != null) {
      const f = c.frame ?? Math.floor(Number(c.timecode) * fps);
      seekFrame(f);
    }
  }

  const getAnnotation = () => {
    const out: Partial<{ timecode: number; frame: number; page: number; pos_x: number; pos_y: number; drawing: Stroke[] }> = {};
    // A pin or drawing is always on the page it was made on.
    if (isDoc && (attachPage || pin || strokes.length)) out.page = page;
    if (isVideo && attachFrame) {
      out.timecode = Math.round(time * 1000) / 1000;
      out.frame = frame;
    }
    if (pin) {
      out.pos_x = pin.x;
      out.pos_y = pin.y;
    }
    if (strokes.length) out.drawing = strokes;
    return out;
  };

  const markers = versionComments.filter((c) => !c.parent_id && c.timecode != null && c.visibility === tab);
  const pageCounts: Record<number, number> = {};
  for (const c of roots) if (c.page) pageCounts[c.page] = (pageCounts[c.page] ?? 0) + 1;

  return (
    // Desktop: fills the window below whatever the layout puts around it (--review-chrome, 5rem on team pages),
    // with a floor so the file stays a usable size in very short windows; the page scrolls instead.
    <div
      className={`flex flex-col gap-4 lg:h-[calc(100dvh-var(--review-chrome,5rem))] lg:flex-row ${isTeam ? "lg:min-h-[36rem] xl:min-h-[30rem]" : "lg:min-h-[30rem]"}`}
    >
      {/* Viewer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {/* A plain link on purpose: an in-app link to /tasks/<id> is caught by the task pop-up,
              but going back from a deliverable should land on the full task page. */}
          <a href={backHref} className="btn-ghost -ml-2 max-w-full text-zinc-500">
            <ArrowLeft className="h-4 w-4 shrink-0" /> <span className="truncate">{taskTitle}</span>
          </a>
          <span className="text-zinc-300">/</span>
          <AssetTitle asset={asset} editable={isTeam && canUpload} />
          <AssetStatusChip status={asset.status} />
          <select
            value={version.id}
            onChange={(e) => router.replace(`?v=${e.target.value}`)}
            className="input !w-auto !py-1 text-xs font-medium"
            title="Version"
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.version}
                {v.id === versions[0].id ? " (latest)" : ""}
              </option>
            ))}
          </select>
          {isDoc && (
            <span className="text-xs text-zinc-500">
              <span className="mr-1 rounded bg-rose-600 px-1 py-0.5 text-[10px] font-bold text-white">PDF</span>
              {pageCount ? `${pageCount} ${pageCount === 1 ? "page" : "pages"}` : ""}
            </span>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {/* The comment layer covers the file, so right-click > Save can't work: this is the only way to save it.
                Clients get it for PDFs only. */}
            {(isTeam || isDoc) && (
              <a href={`${src}?download=1`} className="btn-secondary btn-sm" title={`Download v${version.version}`} download>
                <Download className="h-3.5 w-3.5" /> Download
              </a>
            )}
            <StatusButtons asset={asset} isTeam={isTeam} preview={preview} canApprove={!isTeam || canApprove} />
            {isTeam && canUpload && <AssetUploader taskId={taskId} assetId={asset.id} label="Upload new version" compact />}
            {isTeam && canUpload && <DeleteAsset assetId={asset.id} backHref={backHref} />}
          </div>
        </div>

        <div className={isDoc ? "flex min-h-0 flex-1 gap-3" : "contents"}>
        {isDoc && doc && (
          <div className="card hidden w-[150px] shrink-0 overflow-hidden lg:flex">
            <PageStrip doc={doc} page={page} onPick={goToPage} counts={pageCounts} vertical />
          </div>
        )}
        {/* On desktop this box is a size container, so the video or image is limited to the space the title row
            and controls really leave (100cqh / 100cqw), however many lines they wrap to. */}
        <div
          ref={boxRef}
          className={
            isDoc
              ? `relative flex min-h-40 min-w-0 flex-1 rounded-2xl bg-zinc-200/70 p-4 shadow-card ring-1 ring-black/5 lg:min-h-0 ${zoom > 1 ? "overflow-auto" : "items-center justify-center overflow-hidden"}`
              : "relative flex min-h-[50vh] flex-1 items-center justify-center overflow-hidden rounded-2xl bg-zinc-950 bg-[radial-gradient(circle_at_center,rgb(39_39_42)_0%,rgb(9_9_11)_70%)] p-4 shadow-card ring-1 ring-black/10 lg:min-h-0 lg:[container-type:size]"
          }
        >
          {isDoc && !doc && (
            <div className="m-auto max-w-xs text-center text-sm text-zinc-600">
              {pdf.error ? (
                <>
                  <p className="font-semibold text-zinc-800">Couldn&apos;t show this PDF here</p>
                  <p className="mt-1 text-zinc-500">Download it to review. Comments and approval still work.</p>
                  <a href={`${src}?download=1`} className="btn-secondary btn-sm mt-3" download>
                    <Download className="h-3.5 w-3.5" /> Download
                  </a>
                </>
              ) : (
                <span className="inline-flex items-center gap-2 text-zinc-500">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" /> Opening PDF…
                </span>
              )}
            </div>
          )}
          <div
            ref={stageRef}
            className={`relative leading-[0] ${isDoc ? `${doc ? "" : "hidden"} m-auto shrink-0 shadow-[0_10px_30px_-8px_rgb(16_24_40/0.35)]` : "inline-block max-h-full max-w-full"}`}
          >
            {isDoc ? (
              doc && <PdfPage key={version.id} doc={doc} page={page} box={box} zoom={zoom} />
            ) : isVideo ? (
              <video
                ref={videoRef}
                key={version.id}
                src={src}
                className="block max-h-[calc(100vh-14rem)] max-w-full lg:max-h-[100cqh] lg:max-w-[100cqw]"
                playsInline
                preload="auto"
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={version.id} src={src} alt={asset.title} className="block max-h-[calc(100vh-10rem)] max-w-full select-none lg:max-h-[100cqh] lg:max-w-[100cqw]" draggable={false} />
            )}
            <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
            <div
              className={`absolute inset-0 ${drawMode ? "cursor-crosshair" : "cursor-copy"}`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              title={drawMode ? `Draw on the ${isDoc ? "page" : "frame"}` : "Click to pin a comment here"}
            />
            {/* pins of all visible comments (images, or the current frame of a video) */}
            {roots
              .filter((c) => c.pos_x != null && c.id !== activeId && (!isVideo || c.frame === frame) && (!isDoc || c.page === page))
              .map((c) => (
                <button
                  key={c.id}
                  onClick={() => focusComment(c)}
                  className="absolute z-10 grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-brand-600 text-[10px] font-bold leading-none text-white shadow-lg transition hover:scale-110"
                  style={{ left: `${Number(c.pos_x) * 100}%`, top: `${Number(c.pos_y) * 100}%` }}
                >
                  {roots.indexOf(c) + 1}
                </button>
              ))}
            {shownPin && (
              <span
                className="pointer-events-none absolute z-10 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-rose-500 shadow-lg ring-4 ring-rose-500/30"
                style={{ left: `${shownPin.x * 100}%`, top: `${shownPin.y * 100}%` }}
              />
            )}
          </div>
        </div>
        </div>

        {/* PDF page controls (and the page strip on phones) */}
        {isDoc && (
          <div className="card mt-3 space-y-2 p-2.5">
            <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
              <button className="btn-secondary !px-2" onClick={() => goToPage(page - 1)} disabled={page <= 1} title="Previous page (←)" aria-label="Previous page">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="rounded-md bg-zinc-100 px-2 py-1 font-mono text-xs tabular-nums text-zinc-700">
                Page {page} of {pageCount || "…"}
              </span>
              <button className="btn-secondary !px-2" onClick={() => goToPage(page + 1)} disabled={!pageCount || page >= pageCount} title="Next page (→)" aria-label="Next page">
                <ChevronRight className="h-4 w-4" />
              </button>
              <select value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="input !w-auto !py-1 text-xs" title="Zoom">
                {[1, 1.5, 2, 3].map((z) => (
                  <option key={z} value={z}>
                    {z === 1 ? "Fit" : `${z * 100}%`}
                  </option>
                ))}
              </select>
              <span className="hidden whitespace-nowrap text-xs text-zinc-400 xl:inline">
                <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1 text-[10px]">← →</kbd> page · click the page to pin
              </span>
            </div>
            {doc && (
              <div className="lg:hidden">
                <PageStrip doc={doc} page={page} onPick={goToPage} counts={pageCounts} />
              </div>
            )}
          </div>
        )}

        {/* Video controls */}
        {isVideo && (
          <div className="card mt-3 flex flex-col gap-3 p-3">
            <div
              className="relative h-9 cursor-pointer overflow-hidden rounded-lg bg-zinc-100 ring-1 ring-zinc-200/80 ring-inset"
              onPointerDown={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const ratio = (e.clientX - r.left) / r.width;
                setActiveId(null);
                seekFrame(Math.floor(ratio * duration * fps));
              }}
            >
              <div className="absolute inset-y-0 left-0 bg-brand-100" style={{ width: duration ? `${(time / duration) * 100}%` : 0 }} />
              <div className="absolute inset-y-0 w-0.5 bg-brand-600" style={{ left: duration ? `${(time / duration) * 100}%` : 0 }} />
              {markers.map((c) => (
                <button
                  key={c.id}
                  title={`${fmtTimecode(Number(c.timecode), fps)} · ${byId.get(c.author_id)?.full_name ?? ""}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    focusComment(c);
                  }}
                  className={`absolute top-1/2 h-5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white transition hover:scale-125 ${
                    c.resolved ? "bg-zinc-400" : c.id === activeId ? "bg-rose-500" : "bg-brand-600"
                  }`}
                  style={{ left: duration ? `${(Number(c.timecode) / duration) * 100}%` : 0 }}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <button className="btn-secondary !px-2" onClick={() => seekFrame(currentFrame() - 1)} title="Previous frame (←, or Shift ← for 1 sec)" aria-label="Previous frame">
                <StepBack className="h-4 w-4" />
              </button>
              <button
                className="btn-dark !w-24 justify-center"
                title={playing ? "Pause (Space)" : "Play (Space)"}
                onClick={() => {
                  const v = videoRef.current!;
                  if (v.paused) {
                    clearDraft();
                    setActiveId(null);
                    v.play();
                  } else v.pause();
                }}
              >
                {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                {playing ? "Pause" : "Play"}
              </button>
              <button className="btn-secondary !px-2" onClick={() => seekFrame(currentFrame() + 1)} title="Next frame (→, or Shift → for 1 sec)" aria-label="Next frame">
                <StepForward className="h-4 w-4" />
              </button>
              {(() => {
                // Pad to the longest value this clip can show, so the pill never changes width during playback.
                const totalFrames = Math.max(0, Math.floor(duration * fps + 1e-3));
                const durLabel = fmtTimecode(duration, fps);
                const label = `${fmtTimecode(time, fps).padStart(durLabel.length, " ")} / ${durLabel} · frame ${String(frame).padStart(
                  String(totalFrames).length,
                  " ",
                )}`;
                return (
                  <span className="shrink-0 whitespace-pre rounded-md bg-zinc-100 px-2 py-1 font-mono text-xs tabular-nums text-zinc-700">
                    {label}
                  </span>
                );
              })()}
              <select
                value={rate}
                onChange={(e) => {
                  const r = Number(e.target.value);
                  setRate(r);
                  if (videoRef.current) videoRef.current.playbackRate = r;
                }}
                className="input !w-auto !py-1 text-xs"
              >
                {[0.25, 0.5, 1, 1.5, 2].map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
            </div>
            {/* Left out in short windows, where the video needs the room; the buttons' tooltips name the keys too. */}
            <div className="hidden items-center justify-end gap-1 whitespace-nowrap text-xs text-zinc-400 xl:[@media(min-height:50rem)]:flex">
              <span>
                <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1 text-[10px]">Space</kbd> play/pause ·{" "}
                <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1 text-[10px]">← →</kbd> 1 frame ·{" "}
                <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1 text-[10px]">Shift</kbd> 1 sec
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Comments sidebar */}
      <aside className="card flex max-h-[80vh] w-full shrink-0 flex-col overflow-hidden lg:max-h-none lg:w-80 xl:w-96">
        {isTeam && (
          <div className="seg m-3 mb-0 flex">
            {(["internal", "client"] as const).map((v) => (
              <button
                key={v}
                onClick={() => {
                  setTab(v);
                  setActiveId(null);
                }}
                data-active={tab === v}
                className="seg-item flex-1"
              >
                {v === "internal" ? "Internal" : "Client board"}
                <span className="count bg-zinc-900/5 text-zinc-500">
                  {versionComments.filter((c) => c.visibility === v && !c.parent_id).length}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between px-4 pt-3 text-xs text-zinc-500">
          <span className="font-medium">
            Feedback on v{version.version}
            {otherVersionCount > 0 && ` · ${otherVersionCount} on other versions`}
          </span>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> Show resolved
          </label>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          {roots.length === 0 && (
            <p className="m-1 rounded-lg bg-zinc-50 p-3 text-sm leading-relaxed text-zinc-500 ring-1 ring-zinc-200/60 ring-inset">
              <span className="mb-1 block font-semibold text-zinc-700">No feedback yet</span> {isVideo ? "Pause on a frame, " : isDoc ? "Go to a page, " : ""}click the{" "}
              {isVideo ? "frame" : isDoc ? "page" : "image"} to pin a point or draw on it, then write your comment below.
            </p>
          )}
          {roots.map((c, i) => (
            <div key={c.id}>
              {isDoc && (i === 0 || (roots[i - 1].page ?? 0) !== (c.page ?? 0)) && (
                <p className={`px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400 ${i ? "pt-2" : ""}`}>
                  {c.page ? (
                    <button onClick={() => goToPage(c.page!)} className="uppercase hover:text-zinc-700">
                      Page {c.page}
                    </button>
                  ) : (
                    "Whole document"
                  )}
                </p>
              )}
              <CommentItem
                c={c}
                author={byId.get(c.author_id)}
                me={me}
                people={mentionable}
                byId={byId}
                readOnly={preview}
                canDeleteOthers={!!me.role?.delete_comments}
                active={c.id === activeId}
                onClick={() => focusComment(c)}
                extra={
                  <>
                    <span className="grid h-4 min-w-4 place-items-center rounded-full bg-brand-600 px-1 text-[10px] font-semibold text-white">{i + 1}</span>
                    {isDoc && c.page != null && (
                      <span className="rounded bg-brand-50 px-1 font-mono text-[10px] text-brand-700">p.{c.page}</span>
                    )}
                    {c.timecode != null && (
                      <span className="rounded bg-brand-50 px-1 font-mono text-[10px] text-brand-700">
                        {fmtTimecode(Number(c.timecode), fps)} · f{c.frame}
                      </span>
                    )}
                    {c.drawing && <Pencil className="h-3 w-3 text-zinc-400" aria-label="Has a drawing" />}
                  </>
                }
              />
              <div className="ml-[22px] mt-1 space-y-1 border-l-2 border-zinc-100 pl-3">
                {replies(c.id).map((r) => (
                  <CommentItem key={r.id} c={r} author={byId.get(r.author_id)} me={me} people={mentionable} byId={byId} readOnly={preview} canDeleteOthers={!!me.role?.delete_comments} />
                ))}
                {!preview && (
                  <Composer taskId={taskId} visibility={tab} people={mentionable} parentId={c.id} assetVersionId={version.id} compact />
                )}
              </div>
            </div>
          ))}
        </div>
        {preview ? (
          <p className="border-t border-zinc-200/80 bg-zinc-50/60 p-3 text-xs text-zinc-500">Preview: the client pins, draws and writes feedback here.</p>
        ) : (
        <div className="space-y-2.5 border-t border-zinc-200/80 bg-zinc-50/60 p-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isVideo && (
              <label className="flex cursor-pointer items-center gap-1.5 rounded-md bg-white px-2 py-1 font-medium text-zinc-700 ring-1 ring-zinc-200 ring-inset">
                <input type="checkbox" checked={attachFrame} onChange={(e) => setAttachFrame(e.target.checked)} />
                At {fmtTimecode(time, fps)} (frame {frame})
              </label>
            )}
            {isDoc && (
              <label className="flex cursor-pointer items-center gap-1.5 rounded-md bg-white px-2 py-1 font-medium text-zinc-700 ring-1 ring-zinc-200 ring-inset">
                <input type="checkbox" checked={attachPage || !!pin || strokes.length > 0} disabled={!!pin || strokes.length > 0} onChange={(e) => setAttachPage(e.target.checked)} />
                On page {page}
              </label>
            )}
            <button
              onClick={() => {
                setDrawMode((d) => !d);
                setActiveId(null);
                videoRef.current?.pause();
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ring-1 ring-inset transition ${drawMode ? "bg-zinc-900 text-white ring-zinc-900" : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50"}`}
            >
              <Pencil className="h-3 w-3" /> Draw
            </button>
            {drawMode &&
              PEN_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setPen(c)}
                  className={`h-5 w-5 rounded-full border border-black/10 transition ${pen === c ? "ring-2 ring-zinc-900 ring-offset-1" : "hover:scale-110"}`}
                  style={{ background: c }}
                  aria-label={`Pen colour ${c}`}
                />
              ))}
            {(pin || strokes.length > 0) && (
              <button onClick={clearDraft} className="font-medium text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline">
                Clear {pin ? "pin" : ""}
                {pin && strokes.length ? " & " : ""}
                {strokes.length ? "drawing" : ""}
              </button>
            )}
          </div>
          <Composer
            taskId={taskId}
            visibility={tab}
            people={mentionable}
            assetVersionId={version.id}
            getAnnotation={getAnnotation}
            onPosted={clearDraft}
            placeholder={tab === "client" && isTeam ? "Reply on the client board…" : "Leave feedback… use @ to mention"}
          />
        </div>
        )}
      </aside>
    </div>
  );
}

function AssetTitle({ asset, editable }: { asset: Asset; editable: boolean }) {
  const [title, setTitle] = useState(asset.title);
  const [, start] = useTransition();
  if (!editable) return <h1 className="font-semibold tracking-tight">{asset.title}</h1>;
  return (
    <input
      value={title}
      onChange={(e) => setTitle(e.target.value)}
      onBlur={() => title.trim() && title !== asset.title && start(async () => void (await renameAsset(asset.id, title.trim())))}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className="min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 font-semibold tracking-tight outline-none transition hover:border-zinc-200 hover:bg-white focus:border-brand-400 focus:bg-white"
    />
  );
}

function StatusButtons({
  asset,
  isTeam,
  preview = false,
  canApprove = true,
}: {
  asset: Asset;
  isTeam: boolean;
  preview?: boolean;
  canApprove?: boolean;
}) {
  const [pending, start] = useTransition();
  const set = (s: "in_review" | "changes_requested" | "approved") =>
    start(async () => {
      const r = await setAssetStatus(asset.id, s);
      if (r && "error" in r && r.error) alert(r.error);
    });
  return (
    <div className="flex gap-1">
      {isTeam && asset.status !== "in_review" && (
        <button disabled={pending || preview} onClick={() => set("in_review")} className="btn-secondary btn-sm">
          Back to review
        </button>
      )}
      {asset.status !== "changes_requested" && (
        <button disabled={pending || preview} onClick={() => set("changes_requested")} className="btn-danger btn-sm">
          Request changes
        </button>
      )}
      {asset.status !== "approved" && canApprove && (
        <button
          disabled={pending || preview}
          onClick={() => set("approved")}
          className="btn-success btn-sm"
        >
          <Check className="h-3.5 w-3.5" /> Approve
        </button>
      )}
    </div>
  );
}

function DeleteAsset({ assetId, backHref }: { assetId: string; backHref: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      className="btn-ghost btn-sm text-rose-600 hover:bg-rose-50 hover:text-rose-700"
      title="Delete asset"
      onClick={() => {
        if (!confirm("Delete this asset, all its versions and comments?")) return;
        start(async () => {
          const r = await deleteAsset(assetId);
          if (r && "error" in r && r.error) alert(r.error);
          else window.location.assign(backHref);
        });
      }}
    >
      <Trash2 className="h-3.5 w-3.5" /> Delete
    </button>
  );
}
