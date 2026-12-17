import type { TimeInterval } from "./types";

export const MS_PER_HOUR = 3_600_000;

/** Total time (ms) the intervals cover inside `window`, counting overlaps once. */
export function overlapMs(intervals: TimeInterval[], window: TimeInterval): number {
  const clipped = intervals
    .map((i) => ({ start: Math.max(i.start, window.start), end: Math.min(i.end, window.end) }))
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start);
  let total = 0;
  let curStart = 0;
  let curEnd = 0;
  let open = false;
  for (const i of clipped) {
    if (!open) {
      curStart = i.start;
      curEnd = i.end;
      open = true;
    } else if (i.start <= curEnd) {
      curEnd = Math.max(curEnd, i.end);
    } else {
      total += curEnd - curStart;
      curStart = i.start;
      curEnd = i.end;
    }
  }
  if (open) total += curEnd - curStart;
  return total;
}
