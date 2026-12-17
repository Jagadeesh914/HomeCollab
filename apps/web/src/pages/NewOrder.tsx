import { useEffect, useState, type FormEvent } from "react";
import { SKILL_SUGGESTIONS } from "@homecollab/shared";
import { Icon } from "../components/icons";
import { Button, ErrorState, InlineAlert, LoadingBlock, PageHeader, Panel, TextArea, TextInput } from "../components/ui";
import { CapacityBar } from "../components/widgets";
import { ApiError, api } from "../lib/api";
import { toLocalInput } from "../lib/format";
import { useAsync } from "../lib/hooks";
import { navigate } from "../lib/router";

function defaultWindow() {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(9, 0, 0, 0);
  const end = new Date(start);
  end.setHours(19, 0, 0, 0);
  return { start: toLocalInput(start), end: toLocalInput(end) };
}

export function NewOrder() {
  const load = useAsync(async () => {
    const [p, c] = await Promise.all([api.profile(), api.skillCatalog()]);
    return { profile: p.profile, catalog: c.skills };
  }, []);
  const [f, setF] = useState({ title: "", description: "", demand: "", own: "", prep: "6", dist: "15", ...(() => { const w = defaultWindow(); return { start: w.start, end: w.end }; })() });
  const [skills, setSkills] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Pre-fill capacity and skills from the profile once it has loaded.
  useEffect(() => {
    if (load.data) {
      setF((x) => (x.own === "" ? { ...x, own: String(load.data!.profile.availableCapacity) } : x));
      setSkills((s) => (s.length === 0 ? load.data!.profile.skills : s));
    }
  }, [load.data]);

  if (load.loading && !load.data) return <LoadingBlock label="Preparing the form" />;
  if (load.error || !load.data) return <ErrorState error={load.error ?? "Could not load your profile"} onRetry={load.reload} />;

  const demand = Math.max(0, Math.round(Number(f.demand) || 0));
  const own = Math.max(0, Math.round(Number(f.own) || 0));
  const excess = Math.max(0, demand - own); // paper Eq. 1: E = max(0, D - C)
  const options = [...new Set([...skills, ...SKILL_SUGGESTIONS, ...load.data.catalog])].filter(Boolean);
  const clean = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const toggle = (s: string) => setSkills((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : [...xs, s]));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFields({});
    if (demand === 0) return setFields({ demandUnits: "Enter how many units the customer ordered" });
    if (excess === 0) return setError("Your own capacity already covers this demand, so no collaboration is needed.");
    if (skills.length === 0) return setError("Choose at least one required skill or product.");
    setBusy(true);
    try {
      const { order } = await api.createOrder({
        title: f.title, description: f.description, demandUnits: demand, ownCapacityUnits: own,
        windowStart: new Date(f.start).toISOString(), windowEnd: new Date(f.end).toISOString(),
        preparationHours: Number(f.prep) || 0, maxDistanceKm: Number(f.dist) || 15, skills,
      });
      navigate(`/app/orders/${order.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? "Please fix the highlighted fields." : err.message);
      } else setError("Could not create the order. Please try again.");
    } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="New excess order" subtitle="Tell us about the order that is bigger than your capacity." />
      <form onSubmit={submit} className="space-y-6" noValidate>
        {error ? <InlineAlert tone="error">{error}</InlineAlert> : null}
        <Panel title="The order">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><TextInput label="Title" required value={f.title} onChange={set("title")} error={fields["title"]} placeholder="e.g. Wedding cakes for Saturday" /></div>
            <TextInput label="Units ordered (demand)" type="number" min={1} required value={f.demand} onChange={set("demand")} error={fields["demandUnits"]} hint="Total units the customer wants." />
            <TextInput label="Units you can make yourself" type="number" min={0} value={f.own} onChange={set("own")} error={fields["ownCapacityUnits"]} hint="Defaults to your free capacity." />
            <div className="sm:col-span-2">
              <CapacityBar demand={demand} own={own} />
              <p className="mt-3 text-sm">
                {demand === 0 ? <span className="text-ink-soft">Enter the demand to see how much needs a partner.</span> : excess > 0
                  ? <span><span className="font-bold">{excess} units</span> need a partner.</span>
                  : <span className="font-semibold text-leaf-700">You can cover this yourself, so no collaboration is needed.</span>}
              </p>
            </div>
            <div className="sm:col-span-2"><TextArea label="Notes for partners (optional)" rows={2} value={f.description} onChange={set("description")} error={fields["description"]} maxLength={1000} /></div>
          </div>
        </Panel>

        <Panel title="Required skills or products">
          <div className="flex flex-wrap gap-2">
            {options.map((s) => (
              <button key={s} type="button" aria-pressed={skills.includes(s)} onClick={() => toggle(s)}
                className={`rounded-full border px-3 py-1.5 text-sm font-semibold capitalize transition-colors ${skills.includes(s) ? "border-brand-700 bg-brand-700 text-white" : "border-line bg-white text-ink-soft hover:bg-brand-50"}`}>
                {skills.includes(s) ? <Icon name="check" className="mr-1 inline h-3.5 w-3.5" /> : null}{s}
              </button>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <input aria-label="Add another skill" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Something else, e.g. brownies" maxLength={40} className="h-10 flex-1 rounded-lg border border-line px-3 text-sm" />
            <Button type="button" variant="secondary" disabled={clean(draft).length < 2} onClick={() => { const s = clean(draft); if (s.length >= 2) { setSkills((xs) => (xs.includes(s) ? xs : [...xs, s])); setDraft(""); } }}>Add</Button>
          </div>
          {fields["skills"] ? <p className="mt-2 text-sm text-danger-600">{fields["skills"]}</p> : null}
          <p className="mt-3 text-xs text-ink-soft">Partners need at least half of these to qualify, and the share they cover is part of their score.</p>
        </Panel>

        <Panel title="Timing and distance">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Collaboration window starts" type="datetime-local" value={f.start} onChange={set("start")} error={fields["windowStart"]} />
            <TextInput label="Collaboration window ends" type="datetime-local" value={f.end} onChange={set("end")} error={fields["windowEnd"]} />
            <TextInput label="Preparation time needed (hours)" type="number" min={0} step={0.5} value={f.prep} onChange={set("prep")} error={fields["preparationHours"]} hint="Partners need at least this many free hours in the window." />
            <TextInput label="Maximum distance (km)" type="number" min={1} value={f.dist} onChange={set("dist")} error={fields["maxDistanceKm"]} hint="Partners farther than this are excluded." />
          </div>
        </Panel>

        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="lg" loading={busy} disabled={excess === 0}>Save order</Button>
          <Button type="button" size="lg" variant="ghost" onClick={() => navigate("/app/orders")}>Cancel</Button>
        </div>
      </form>
    </div>
  );
}
