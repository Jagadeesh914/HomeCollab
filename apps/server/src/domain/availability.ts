import type { TimeInterval } from "@homecollab/matching-engine";
import type { SlotRecord } from "./types";

const DAY_MS = 86_400_000;
const MAX_WINDOW_DAYS = 62;

/**
 * Expands a weekly schedule (local time, Monday = 0) into absolute UTC intervals inside `window`.
 * `utcOffsetMinutes` is a fixed offset (e.g. 330 for India); daylight saving is not modelled.
 */
export function expandWeeklySlots(
  slots: readonly SlotRecord[],
  utcOffsetMinutes: number,
  window: { start: number; end: number },
): TimeInterval[] {
  if (!(window.end > window.start) || slots.length === 0) return [];
  const offsetMs = utcOffsetMinutes * 60_000;
  const firstDay = Math.floor((window.start + offsetMs) / DAY_MS);
  const lastDay = Math.min(Math.floor((window.end - 1 + offsetMs) / DAY_MS), firstDay + MAX_WINDOW_DAYS);
  const out: TimeInterval[] = [];
  for (let day = firstDay; day <= lastDay; day++) {
    const weekday = (((day + 3) % 7) + 7) % 7; // 1970-01-01 was a Thursday (= 3 with Monday = 0)
    const dayStartUtc = day * DAY_MS - offsetMs;
    for (const s of slots) {
      if (s.weekday !== weekday) continue;
      const start = Math.max(window.start, dayStartUtc + s.startMinute * 60_000);
      const end = Math.min(window.end, dayStartUtc + s.endMinute * 60_000);
      if (end > start) out.push({ start, end });
    }
  }
  return out;
}

/** Local weekday (Monday = 0) of an instant for a fixed UTC offset. */
export function localWeekday(instantMs: number, utcOffsetMinutes: number): number {
  const day = Math.floor((instantMs + utcOffsetMinutes * 60_000) / DAY_MS);
  return (((day + 3) % 7) + 7) % 7;
}
