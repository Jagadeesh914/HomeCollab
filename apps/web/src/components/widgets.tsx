import { useState } from "react";
import type { AvailabilitySlotDto, FactorKey, RecommendationDto } from "@homecollab/shared";
import { WEEKDAYS } from "@homecollab/shared";
import { minutesToTime, pct, timeToMinutes } from "../lib/format";
import { Icon } from "./icons";
import { Button, cx } from "./ui";

/** One colour per matching factor, used for the stacked score bar and the table swatches. */
export const FACTOR_COLORS: Record<FactorKey, string> = {
  skill: "#26308a",
  capacity: "#e0a010",
  location: "#23805a",
  availability: "#2b8fb3",
  reliability: "#8a56b8",
  experience: "#8c8576",
};

/** Stacked bar of factor contributions plus a table (paper Eq. 11: C_k = w_k x S_k, M = sum C_k). */
export function ScoreBreakdown({ rec }: { rec: Pick<RecommendationDto, "score" | "explanation"> }) {
  const factors = rec.explanation.factors;
  return (
    <div>
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-mist" role="img" aria-label={`Match score ${pct(rec.score, 1)}, made of six factor contributions`}>
        {factors.map((f) => (
          <div key={f.key} title={`${f.label}: ${(f.contribution * 100).toFixed(1)} points`} style={{ width: `${f.contribution * 100}%`, background: FACTOR_COLORS[f.key] }} />
        ))}
      </div>
      <p className="mt-1 text-xs text-ink-faint">The full bar is 100 points. The filled part is the match score.</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-sm">
          <thead>
            <tr className="text-xs text-ink-faint">
              <th className="py-1.5 pr-3 font-semibold">Factor</th>
              <th className="px-2 py-1.5 text-right font-semibold">Score</th>
              <th className="px-2 py-1.5 text-right font-semibold">Weight</th>
              <th className="py-1.5 pl-2 text-right font-semibold">Points</th>
            </tr>
          </thead>
          <tbody>
            {factors.map((f) => (
              <tr key={f.key} className="border-t border-line">
                <td className="py-2 pr-3">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-3 w-3 rounded-sm" style={{ background: FACTOR_COLORS[f.key] }} />
                    {f.label}
                  </span>
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{pct(f.score)}</td>
                <td className="px-2 py-2 text-right tabular-nums text-ink-soft">{pct(f.weight)}</td>
                <td className="py-2 pl-2 text-right font-semibold tabular-nums">{(f.contribution * 100).toFixed(1)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-ink">
              <td className="py-2 pr-3 font-bold" colSpan={3}>Match score</td>
              <td className="py-2 pl-2 text-right font-bold tabular-nums">{(rec.score * 100).toFixed(1)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Demand split into what you can make yourself and the excess that needs a partner (paper Eq. 1). */
export function CapacityBar({ demand, own }: { demand: number; own: number }) {
  const safeDemand = Math.max(demand, 0);
  const mine = Math.min(Math.max(own, 0), safeDemand);
  const excess = Math.max(0, safeDemand - Math.max(own, 0));
  const ownPct = safeDemand > 0 ? (mine / safeDemand) * 100 : 0;
  return (
    <div>
      <div className="flex h-7 w-full overflow-hidden rounded-lg bg-mist text-xs font-semibold" role="img" aria-label={`${mine} units covered by you, ${excess} units overflow`}>
        <div className="grid place-items-center bg-brand-700 text-white" style={{ width: `${ownPct}%` }}>{ownPct > 14 ? mine : ""}</div>
        <div className="grid flex-1 place-items-center bg-saffron-400 text-ink">{excess > 0 && 100 - ownPct > 14 ? excess : ""}</div>
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-ink-soft">
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-brand-700" />You can make {mine}</span>
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-saffron-400" />Needs a partner: {excess}</span>
      </div>
    </div>
  );
}

export function Stars({ value, size = "h-4 w-4" }: { value: number; size?: string }) {
  return (
    <span className="inline-flex" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name="star" className={cx(size, i <= Math.round(value) ? "fill-saffron-400 text-saffron-500" : "text-line")} />
      ))}
    </span>
  );
}

export function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="inline-flex gap-1" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? "s" : ""}`} onClick={() => onChange(i)} className="rounded p-0.5">
          <Icon name="star" className={cx("h-7 w-7", i <= value ? "fill-saffron-400 text-saffron-500" : "text-line hover:text-saffron-400")} />
        </button>
      ))}
    </div>
  );
}

/** Horizontal bar list for small count breakdowns. */
export function BarList({ rows }: { rows: Array<{ label: string; value: number; color?: string }> }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-3 text-sm">
          <span className="capitalize text-ink-soft">{r.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-mist"><span className="block h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? "#3340a8" }} /></span>
          <span className="text-right font-semibold tabular-nums">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Circular percentage indicator. `value` null renders an empty ring with "N/A". */
export function Ring({ value, label }: { value: number | null; label: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const filled = value === null ? 0 : (Math.min(100, Math.max(0, value)) / 100) * c;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90" role="img" aria-label={`${label}: ${value === null ? "not available" : value + " percent"}`}>
        <circle cx="40" cy="40" r={r} fill="none" stroke="#dfe2ea" strokeWidth="9" />
        <circle cx="40" cy="40" r={r} fill="none" stroke="#26308a" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${filled} ${c}`} />
      </svg>
      <div>
        <div className="font-display text-3xl font-bold tabular-nums">{value === null ? "N/A" : `${value}%`}</div>
        <div className="text-sm text-ink-soft">{label}</div>
      </div>
    </div>
  );
}

// ---------- Weekly availability editor ----------
export function AvailabilityEditor({ slots, onChange }: { slots: AvailabilitySlotDto[]; onChange: (s: AvailabilitySlotDto[]) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const byDay = (d: number) => slots.map((s, i) => ({ s, i })).filter((x) => x.s.weekday === d).sort((a, b) => a.s.startMinute - b.s.startMinute);
  const update = (i: number, patch: Partial<AvailabilitySlotDto>) => onChange(slots.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const remove = (i: number) => onChange(slots.filter((_, j) => j !== i));
  const add = (weekday: number) => {
    const day = byDay(weekday);
    const last = day[day.length - 1]?.s;
    const start = last ? Math.min(last.endMinute + 60, 1380) : 540;
    onChange([...slots, { weekday, startMinute: start, endMinute: Math.min(start + 240, 1440) }]);
  };
  const preset = (days: number[], from: number, to: number) => onChange(days.map((weekday) => ({ weekday, startMinute: from, endMinute: to })));

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={() => preset([0, 1, 2, 3, 4, 5], 480, 1200)}>Mon to Sat, 8:00 to 20:00</Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => preset([0, 1, 2, 3, 4], 540, 1080)}>Weekdays, 9:00 to 18:00</Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => preset([5, 6], 480, 1200)}>Weekends only</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange([])}>Clear all</Button>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line bg-white">
        {WEEKDAYS.map((name, d) => {
          const day = byDay(d);
          return (
            <li key={name} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start">
              <div className="flex w-32 shrink-0 items-center justify-between sm:block">
                <span className="text-sm font-semibold">{name}</span>
                {day.length === 0 ? <span className="text-xs text-ink-faint sm:block">Not available</span> : null}
              </div>
              <div className="flex-1 space-y-2">
                {day.map(({ s, i }) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <input aria-label={`${name} start time`} type="time" step={900} value={minutesToTime(s.startMinute)} onChange={(e) => update(i, { startMinute: timeToMinutes(e.target.value) })} className="h-9 rounded-lg border border-line px-2 text-sm" />
                    <span className="text-sm text-ink-soft">to</span>
                    <input aria-label={`${name} end time`} type="time" step={900} value={s.endMinute === 1440 ? "23:59" : minutesToTime(s.endMinute)} onChange={(e) => update(i, { endMinute: e.target.value === "23:59" ? 1440 : timeToMinutes(e.target.value) })} className="h-9 rounded-lg border border-line px-2 text-sm" />
                    {s.endMinute <= s.startMinute ? <span className="text-xs text-danger-600">End must be after start</span> : null}
                    <button type="button" aria-label={`Remove ${name} slot`} onClick={() => remove(i)} className="rounded p-1.5 text-ink-faint hover:bg-danger-50 hover:text-danger-600"><Icon name="x" className="h-4 w-4" /></button>
                  </div>
                ))}
                <button type="button" onClick={() => { add(d); setOpen(d); }} className="text-sm font-semibold text-brand-700 hover:underline" data-open={open === d}>+ Add hours</button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
