import { format, parseISO, isBefore, startOfDay } from "date-fns";

export function fmtDate(d: string | null | undefined, pattern = "d MMM") {
  if (!d) return "";
  return format(parseISO(d), pattern);
}

export function isOverdue(d: string | null | undefined, status?: string) {
  if (!d || status === "published" || status === "approved" || status === "scheduled" || status === "done") return false;
  return isBefore(parseISO(d), startOfDay(new Date()));
}

export function fmtTimecode(seconds: number, fps?: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const base = `${m}:${String(s).padStart(2, "0")}`;
  if (!fps) return base;
  const f = Math.floor((seconds - Math.floor(seconds)) * fps);
  return `${base}:${String(f).padStart(2, "0")}`;
}

export function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return format(new Date(iso), "d MMM yyyy");
}
