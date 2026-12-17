import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { expandWeeklySlots, localWeekday } from "../src/domain/availability";

const H = 3_600_000;

describe("expandWeeklySlots", () => {
  it("converts local (IST) weekly slots into UTC intervals inside the window", () => {
    // Tuesday 2026-12-08, slot 09:00-17:00 IST = 03:30-11:30 UTC.
    const window = { start: Date.UTC(2026, 11, 8, 0), end: Date.UTC(2026, 11, 9, 0) };
    const out = expandWeeklySlots([{ weekday: 1, startMinute: 540, endMinute: 1020 }], 330, window);
    assert.deepEqual(out, [{ start: Date.UTC(2026, 11, 8, 3, 30), end: Date.UTC(2026, 11, 8, 11, 30) }]);
  });
  it("ignores other weekdays and clips to the window", () => {
    const window = { start: Date.UTC(2026, 11, 8, 6), end: Date.UTC(2026, 11, 8, 9) };
    const out = expandWeeklySlots(
      [{ weekday: 1, startMinute: 480, endMinute: 1200 }, { weekday: 2, startMinute: 0, endMinute: 1440 }],
      330,
      window,
    );
    assert.deepEqual(out, [{ start: window.start, end: window.end }]);
  });
  it("covers every day of a multi-day window", () => {
    const window = { start: Date.UTC(2026, 11, 7, 0), end: Date.UTC(2026, 11, 14, 0) };
    const all = Array.from({ length: 7 }, (_, d) => ({ weekday: d, startMinute: 600, endMinute: 660 }));
    const out = expandWeeklySlots(all, 0, window);
    assert.equal(out.length, 7);
    assert.ok(out.every((i) => i.end - i.start === H));
  });
  it("returns nothing without slots or with an empty window", () => {
    assert.deepEqual(expandWeeklySlots([], 330, { start: 0, end: H }), []);
    assert.deepEqual(expandWeeklySlots([{ weekday: 0, startMinute: 0, endMinute: 60 }], 330, { start: H, end: H }), []);
  });
  it("localWeekday: 2026-12-08 is a Tuesday (Monday = 0); IST can roll the day over", () => {
    assert.equal(localWeekday(Date.UTC(2026, 11, 8, 12), 330), 1);
    assert.equal(localWeekday(Date.UTC(2026, 11, 8, 20), 330), 2); // 01:30 IST on Wednesday
    assert.equal(localWeekday(Date.UTC(1970, 0, 1, 12), 0), 3); // Thursday
  });
});
