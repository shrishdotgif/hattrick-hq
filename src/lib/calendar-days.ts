import { addDays, format, parseISO } from "date-fns";

/** Days marked for the whole team on the main calendar. Never shown to clients. */
export type CalendarDayKind = "holiday" | "wfh";
export type CalendarDay = { day: string; kind: CalendarDayKind; note: string | null };

/** The most days one go can mark or remove. */
export const MAX_MARK_DAYS = 60;
export const MAX_NOTE = 60;

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseISO(s).getTime());
const nextDay = (d: string, n: number) => format(addDays(parseISO(d), n), "yyyy-MM-dd");

/** Every day from `from` to `to`, both included. Null if the dates are missing, back to front or too far apart. */
export function daysBetween(from: string, to: string): string[] | null {
  if (!isDate(from) || !isDate(to) || to < from) return null;
  const days: string[] = [];
  for (let d = from; d <= to; d = nextDay(d, 1)) {
    if (days.length === MAX_MARK_DAYS) return null;
    days.push(d);
  }
  return days;
}

/** The unbroken run of days marked the same way around `day`, so a three-day WFH opens as three days. */
export function runAround(day: string, marks: Map<string, CalendarDay>) {
  const mark = marks.get(day);
  const same = (d: string) => {
    const m = marks.get(d);
    return !!m && !!mark && m.kind === mark.kind && m.note === mark.note;
  };
  let from = day;
  let to = day;
  while (same(nextDay(from, -1))) from = nextDay(from, -1);
  while (same(nextDay(to, 1))) to = nextDay(to, 1);
  return { from, to };
}
