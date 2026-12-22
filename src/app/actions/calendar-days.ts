"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireTeam } from "@/lib/auth";
import { canMarkDays } from "@/lib/permissions";
import { MAX_MARK_DAYS, MAX_NOTE, daysBetween, type CalendarDayKind } from "@/lib/calendar-days";

const NOT_ALLOWED = "Your role can't mark WFH and holidays";
const BAD_DATES = `Pick a To date on or after the From date, up to ${MAX_MARK_DAYS} days`;

/** Mark every day in the range. A day that is already marked gets the new mark. */
export async function markDays(input: { from: string; to: string; kind: CalendarDayKind; note: string }) {
  const me = await requireTeam();
  if (!canMarkDays(me.role)) return { error: NOT_ALLOWED };
  if (input.kind !== "holiday" && input.kind !== "wfh") return { error: "Pick public holiday or work from home" };
  const days = daysBetween(input.from, input.to);
  if (!days) return { error: BAD_DATES };
  const note = input.note.trim().slice(0, MAX_NOTE) || null;
  const supabase = await createClient();
  const { error } = await supabase.from("calendar_days").upsert(days.map((day) => ({ day, kind: input.kind, note })));
  if (error) return { error: error.message };
  revalidatePath("/calendar");
  return { ok: true };
}

/** Take the marks off every day in the range. */
export async function unmarkDays(from: string, to: string) {
  const me = await requireTeam();
  if (!canMarkDays(me.role)) return { error: NOT_ALLOWED };
  if (!daysBetween(from, to)) return { error: BAD_DATES };
  const supabase = await createClient();
  const { error } = await supabase.from("calendar_days").delete().gte("day", from).lte("day", to);
  if (error) return { error: error.message };
  revalidatePath("/calendar");
  return { ok: true };
}
