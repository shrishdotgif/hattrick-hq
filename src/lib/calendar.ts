import { endOfMonth, endOfWeek, format, parseISO, startOfMonth, startOfWeek } from "date-fns";

export const DATE_FIELDS = [
  { value: "publish", column: "publish_date", label: "Publish dates" },
  { value: "delivery", column: "delivery_date", label: "Delivery dates" },
  { value: "deadline", column: "deadline", label: "Deadlines" },
] as const;

export function monthRange(m: string | undefined) {
  const base = m && /^\d{4}-\d{2}$/.test(m) ? parseISO(`${m}-01`) : new Date();
  const start = startOfWeek(startOfMonth(base), { weekStartsOn: 1 });
  const end = endOfWeek(endOfMonth(base), { weekStartsOn: 1 });
  return { base, from: format(start, "yyyy-MM-dd"), to: format(end, "yyyy-MM-dd") };
}

export function columnFor(field: string | undefined) {
  return (DATE_FIELDS.find((f) => f.value === field) ?? DATE_FIELDS[0]);
}
