import { PAPER_WEIGHTS_PREVIEW } from "./landingData";
import { Icon, type IconName } from "../components/icons";
import { Logo } from "../components/shell";
import { FACTOR_COLORS } from "../components/widgets";
import { useAuth } from "../lib/auth";
import { Link } from "../lib/router";
import type { FactorKey } from "@homecollab/shared";

const buttonBase = "inline-flex h-12 items-center justify-center gap-2 rounded-lg px-6 text-base font-semibold transition-colors";

/** Illustrative only: not real data. Shows the idea of the product on the home page. */
function OverflowExample() {
  const rows: Array<{ name: string; area: string; score: number; parts: Array<[FactorKey, number]> }> = [
    { name: "Partner A", area: "2 km away", score: 88, parts: [["skill", 29], ["capacity", 25], ["location", 13], ["availability", 15], ["reliability", 8], ["experience", 4]] },
    { name: "Partner B", area: "6 km away", score: 79, parts: [["skill", 27], ["capacity", 25], ["location", 9], ["availability", 12], ["reliability", 4], ["experience", 2]] },
  ];
  return (
    <div className="hc-rise rounded-3xl border border-line bg-white p-5 shadow-[0_20px_50px_-24px_rgba(38,48,138,0.45)] sm:p-6" aria-label="Illustrative example of the product">
      <div className="mb-1 flex items-center justify-between">
        <p className="text-sm font-bold">Wedding order: 100 cakes</p>
        <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-semibold text-ink-soft">Illustrative example</span>
      </div>
      <div className="mt-3 flex h-8 overflow-hidden rounded-lg text-xs font-bold">
        <div className="grid place-items-center bg-brand-700 text-white" style={{ width: "40%" }}>40 yours</div>
        <div className="grid flex-1 place-items-center bg-saffron-400 text-ink">60 need a partner</div>
      </div>
      <p className="mb-4 mt-4 text-xs font-semibold text-ink-soft">Ranked partners, and why</p>
      <ul className="space-y-3">
        {rows.map((r, i) => (
          <li key={r.name} className="rounded-xl border border-line p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{i + 1}</span>
                <div>
                  <p className="text-sm font-bold leading-tight">{r.name}</p>
                  <p className="text-xs text-ink-soft">{r.area}</p>
                </div>
              </div>
              <p className="font-display text-2xl font-bold">{r.score}<span className="text-sm text-ink-faint">/100</span></p>
            </div>
            <div className="mt-2.5 flex h-2.5 overflow-hidden rounded-full bg-mist">
              {r.parts.map(([k, v]) => <span key={k} style={{ width: `${v}%`, background: FACTOR_COLORS[k] }} />)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const STEPS: Array<{ icon: IconName; title: string; text: string }> = [
  { icon: "user", title: "Set up your kitchen", text: "Add your skills, how much you can make, and the hours you work." },
  { icon: "orders", title: "Log the overflow", text: "Enter the order. The platform works out how much is beyond your capacity." },
  { icon: "shield", title: "Filter", text: "Anyone who cannot actually take the order is removed first: capacity, hours, skills, distance, preparation time." },
  { icon: "chart", title: "Rank and explain", text: "Who is left is scored on six factors. You see each factor's contribution." },
  { icon: "people", title: "Request and rate", text: "Send a request, coordinate the work, then rate each other to build trust." },
];

export function Landing() {
  const { state } = useAuth();
  const authed = state.status === "authed";
  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link to="/"><Logo /></Link>
        <nav className="flex items-center gap-2 text-sm font-semibold">
          <a href="#how" className="hidden rounded-lg px-3 py-2 text-ink-soft hover:text-ink sm:block">How it works</a>
          <a href="#method" className="hidden rounded-lg px-3 py-2 text-ink-soft hover:text-ink sm:block">The method</a>
          {authed ? (
            <Link to="/app" className="rounded-lg bg-brand-700 px-4 py-2 text-white hover:bg-brand-800">Open dashboard</Link>
          ) : (
            <>
              <Link to="/login" className="rounded-lg px-3 py-2 text-brand-700 hover:bg-brand-50">Sign in</Link>
              <Link to="/register" className="rounded-lg bg-brand-700 px-4 py-2 text-white hover:bg-brand-800">Create account</Link>
            </>
          )}
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-16">
        <div>
          <h1 className="text-4xl font-bold leading-[1.05] sm:text-5xl lg:text-6xl">When the order is bigger than your kitchen.</h1>
          <p className="mt-5 max-w-xl text-lg text-ink-soft">
            HomeCollab helps home bakers and cooks find a nearby partner with the right skills, free capacity and time to take the overflow, and shows exactly why each partner was ranked.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to={authed ? "/app/orders/new" : "/register"} className={`${buttonBase} bg-saffron-400 text-ink hover:bg-saffron-500`}>
              {authed ? "Log an excess order" : "Create a free account"}<Icon name="arrow" className="h-4 w-4" />
            </Link>
            {!authed && <Link to="/login" className={`${buttonBase} border border-line bg-white text-ink hover:bg-mist`}>Sign in</Link>}
          </div>
          <p className="mt-6 max-w-lg text-sm text-ink-faint">Implements the multi-factor partner-selection method from our presented research paper. Demo data in this app is synthetic and labeled as such.</p>
        </div>
        <OverflowExample />
      </section>

      <section id="how" className="border-y border-line bg-mist">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-3xl font-bold">From too many orders to a confirmed partner</h2>
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl bg-white p-5">
                <span className="mb-4 flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-50 text-brand-700"><Icon name={s.icon} /></span>
                  <span className="text-sm font-bold text-ink-faint">Step {i + 1}</span>
                </span>
                <h3 className="text-base font-bold">{s.title}</h3>
                <p className="mt-1.5 text-sm text-ink-soft">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="method" className="mx-auto grid max-w-6xl gap-12 px-5 py-20 lg:grid-cols-2">
        <div>
          <h2 className="text-3xl font-bold">A ranking you can read</h2>
          <p className="mt-4 text-ink-soft">
            Many tools show a list with no reasons. Here the score is a plain weighted sum of six factors, so every recommendation can be explained by showing what each factor added.
          </p>
          <p className="mt-4 text-ink-soft">
            A candidate who fails a basic requirement, such as having too little free capacity or being too far away, never reaches the ranking. One strong attribute cannot rescue an unsuitable partner.
          </p>
        </div>
        <div className="rounded-2xl border border-line">
          <div className="border-b border-line px-5 py-3 text-sm font-bold">The six factors and their weights</div>
          <ul className="divide-y divide-line">
            {PAPER_WEIGHTS_PREVIEW.map((f) => (
              <li key={f.key} className="flex items-center gap-4 px-5 py-3.5">
                <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: FACTOR_COLORS[f.key] }} />
                <span className="flex-1 text-sm font-semibold">{f.label}</span>
                <span className="hidden text-sm text-ink-soft sm:block">{f.note}</span>
                <span className="w-12 text-right text-sm font-bold tabular-nums">{f.weight}%</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-brand-900">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-14 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-bold text-white sm:text-3xl">Ready for your next big order?</h2>
            <p className="mt-1 text-brand-200">Set up your profile in a few minutes.</p>
          </div>
          <Link to={authed ? "/app" : "/register"} className={`${buttonBase} bg-saffron-400 text-ink hover:bg-saffron-500`}>{authed ? "Open dashboard" : "Create a free account"}</Link>
        </div>
      </section>
      <footer className="mx-auto max-w-6xl px-5 py-8 text-sm text-ink-faint">HomeCollab, a research-based prototype. Demo accounts and data are synthetic.</footer>
    </div>
  );
}
