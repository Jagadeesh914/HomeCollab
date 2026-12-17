import { useEffect, useState, type FormEvent } from "react";
import { CITY_PRESETS, SKILL_SUGGESTIONS, type AvailabilitySlotDto, type ProfileDto } from "@homecollab/shared";
import { Icon } from "../components/icons";
import { Badge, Button, DemoBadge, ErrorState, InlineAlert, LoadingBlock, PageHeader, Panel, TextArea, TextInput, useToast } from "../components/ui";
import { AvailabilityEditor, Stars } from "../components/widgets";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useAsync } from "../lib/hooks";

function BusinessPanel({ profile, onSaved }: { profile: ProfileDto; onSaved: (p: ProfileDto) => void }) {
  const toast = useToast();
  const { refresh } = useAuth();
  const [f, setF] = useState({ businessName: profile.businessName, ownerName: profile.ownerName, bio: profile.bio, city: profile.city });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFields({});
    try {
      const preset = CITY_PRESETS.find((c) => c.name === f.city);
      const { profile: p } = await api.updateProfile({ ...f, ...(preset && f.city !== profile.city ? { lat: preset.lat, lng: preset.lng } : {}) });
      onSaved(p);
      await refresh();
      toast("success", "Business details saved");
    } catch (err) {
      if (err instanceof ApiError) { setFields(err.fields); toast("error", err.message); }
    } finally { setBusy(false); }
  };

  return (
    <Panel title="Business details">
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" noValidate>
        <TextInput label="Business name" value={f.businessName} onChange={set("businessName")} error={fields["businessName"]} />
        <TextInput label="Your name" value={f.ownerName} onChange={set("ownerName")} error={fields["ownerName"]} />
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="city">City</label>
          <select id="city" value={f.city} onChange={set("city")} className="h-10 w-full rounded-lg border border-line bg-white px-3 text-sm">
            {[...new Set([profile.city, ...CITY_PRESETS.map((c) => c.name)])].map((c) => <option key={c}>{c}</option>)}
          </select>
          <p className="mt-1.5 text-xs text-ink-soft">Choosing a different city moves your map position to that city's centre. Other entrepreneurs only ever see your city and an approximate distance, never your exact address.</p>
        </div>
        <div className="sm:col-span-2"><TextArea label="About your kitchen" rows={3} value={f.bio} onChange={set("bio")} error={fields["bio"]} maxLength={500} hint="Optional. Up to 500 characters." /></div>
        <div className="sm:col-span-2"><Button type="submit" loading={busy}>Save details</Button></div>
      </form>
    </Panel>
  );
}

function CapacityPanel({ profile, onSaved }: { profile: ProfileDto; onSaved: (p: ProfileDto) => void }) {
  const toast = useToast();
  const [f, setF] = useState({ capacityUnits: String(profile.capacityUnits), committedUnits: String(profile.committedUnits), declaredExperienceOrders: String(profile.declaredExperienceOrders), openToCollab: profile.openToCollab });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const capacity = Math.max(0, Math.round(Number(f.capacityUnits) || 0));
  const committed = Math.max(0, Math.round(Number(f.committedUnits) || 0));
  const free = Math.max(0, capacity - committed);
  const invalid = committed > capacity;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFields({});
    try {
      const { profile: p } = await api.updateProfile({
        capacityUnits: capacity, committedUnits: committed, openToCollab: f.openToCollab,
        declaredExperienceOrders: Math.max(0, Math.round(Number(f.declaredExperienceOrders) || 0)),
      });
      onSaved(p);
      toast("success", "Capacity saved");
    } catch (err) {
      if (err instanceof ApiError) { setFields(err.fields); toast("error", err.message); }
    } finally { setBusy(false); }
  };

  return (
    <Panel title="Capacity and workload">
      <form onSubmit={save} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextInput label="Capacity per order cycle" type="number" min={0} value={f.capacityUnits} onChange={(e) => setF({ ...f, capacityUnits: e.target.value })} error={fields["capacityUnits"]} hint="Most units you can make." />
          <TextInput label="Already committed" type="number" min={0} value={f.committedUnits} onChange={(e) => setF({ ...f, committedUnits: e.target.value })} error={invalid ? "Cannot be more than your capacity" : fields["committedUnits"]} hint="Units promised to other work." />
          <TextInput label="Past orders (self-declared)" type="number" min={0} value={f.declaredExperienceOrders} onChange={(e) => setF({ ...f, declaredExperienceOrders: e.target.value })} error={fields["declaredExperienceOrders"]} hint="Counts toward your experience score." />
        </div>
        <div className="flex items-center justify-between rounded-xl bg-mist px-4 py-3 text-sm">
          <span className="text-ink-soft">Free capacity offered to partners</span>
          <span className="font-display text-2xl font-bold tabular-nums">{invalid ? 0 : free}</span>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={f.openToCollab} onChange={(e) => setF({ ...f, openToCollab: e.target.checked })} className="mt-0.5 h-4 w-4 accent-[#26308a]" />
          <span><span className="font-semibold">Open to collaboration requests.</span> <span className="text-ink-soft">When off, you will not appear in anyone's recommendations.</span></span>
        </label>
        <Button type="submit" loading={busy} disabled={invalid}>Save capacity</Button>
      </form>
    </Panel>
  );
}

function SkillsPanel({ initial, suggestions }: { initial: string[]; suggestions: string[] }) {
  const toast = useToast();
  const [skills, setSkills] = useState(initial);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const add = (raw: string) => {
    const s = clean(raw);
    if (s.length < 2 || skills.includes(s)) return setDraft("");
    setSkills([...skills, s]);
    setDraft("");
  };
  const options = [...new Set([...SKILL_SUGGESTIONS, ...suggestions])].filter((s) => !skills.includes(s));

  const save = async () => {
    setBusy(true);
    try {
      const out = await api.setSkills(skills);
      setSkills(out.skills);
      toast("success", "Skills saved");
    } catch (err) { toast("error", err instanceof Error ? err.message : "Could not save skills"); } finally { setBusy(false); }
  };

  return (
    <Panel title="Skills and products">
      <p className="mb-3 text-sm text-ink-soft">List what you can make. Partners are matched on how many of an order's required skills you have.</p>
      <div className="mb-3 flex min-h-10 flex-wrap gap-2">
        {skills.length === 0 ? <span className="text-sm text-ink-faint">No skills yet.</span> : null}
        {skills.map((s) => (
          <span key={s} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-sm font-semibold capitalize text-brand-700">
            {s}
            <button type="button" aria-label={`Remove ${s}`} onClick={() => setSkills(skills.filter((x) => x !== s))} className="rounded-full p-0.5 hover:bg-brand-100"><Icon name="x" className="h-3.5 w-3.5" /></button>
          </span>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); add(draft); }} className="flex gap-2">
        <input aria-label="Add a skill" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a skill, e.g. cake baking" maxLength={40} className="h-10 flex-1 rounded-lg border border-line px-3 text-sm" />
        <Button type="submit" variant="secondary" disabled={clean(draft).length < 2}>Add</Button>
      </form>
      {options.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-ink-faint">Suggestions:</span>
          {options.slice(0, 8).map((s) => <button key={s} type="button" onClick={() => add(s)} className="rounded-full border border-line px-2.5 py-0.5 text-xs font-semibold capitalize text-ink-soft hover:bg-brand-50">+ {s}</button>)}
        </div>
      ) : null}
      <div className="mt-4"><Button onClick={save} loading={busy}>Save skills</Button></div>
    </Panel>
  );
}

function AvailabilityPanel({ initial }: { initial: AvailabilitySlotDto[] }) {
  const toast = useToast();
  const [slots, setSlots] = useState(initial);
  const [busy, setBusy] = useState(false);
  const bad = slots.some((s) => s.endMinute <= s.startMinute);
  const save = async () => {
    setBusy(true);
    try {
      const out = await api.setAvailability(slots);
      setSlots(out.slots);
      toast("success", "Weekly hours saved");
    } catch (err) { toast("error", err instanceof Error ? err.message : "Could not save hours"); } finally { setBusy(false); }
  };
  return (
    <Panel title="Weekly availability">
      <p className="mb-3 text-sm text-ink-soft">When can you take on collaboration work? Times are in India Standard Time. A partner's hours must overlap an order's window.</p>
      <AvailabilityEditor slots={slots} onChange={setSlots} />
      {slots.length === 0 ? <div className="mt-3"><InlineAlert tone="warn">With no hours set, you will never be recommended because nobody can be matched to your time.</InlineAlert></div> : null}
      <div className="mt-4"><Button onClick={save} loading={busy} disabled={bad}>Save weekly hours</Button></div>
    </Panel>
  );
}

export function Profile() {
  const load = useAsync(async () => {
    const [p, a, c] = await Promise.all([api.profile(), api.availability(), api.skillCatalog()]);
    return { profile: p.profile, slots: a.slots, catalog: c.skills };
  }, []);
  const [profile, setProfile] = useState<ProfileDto | null>(null);
  useEffect(() => { if (load.data) setProfile(load.data.profile); }, [load.data]);

  if (load.loading && !load.data) return <LoadingBlock label="Loading your profile" />;
  if (load.error || !load.data || !profile) return <ErrorState error={load.error ?? "Could not load your profile"} onRetry={load.reload} />;

  return (
    <div className="space-y-6">
      <PageHeader title="Profile and capacity" subtitle="This is what other entrepreneurs are matched against, so keep it accurate." actions={profile.isSynthetic ? <DemoBadge /> : null} />
      <Panel title="Your track record">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
          <div>
            <p className="text-ink-soft">Reliability</p>
            <p className="font-display text-3xl font-bold tabular-nums">{Math.round(profile.reliability.score * 100)}<span className="text-base text-ink-faint">/100</span></p>
          </div>
          <div>
            <p className="text-ink-soft">Ratings</p>
            <p className="flex items-center gap-2 font-semibold">{profile.reliability.averageStars !== null ? <><Stars value={profile.reliability.averageStars} />{profile.reliability.averageStars.toFixed(1)} from {profile.reliability.ratingCount}</> : "No ratings yet"}</p>
          </div>
          <div>
            <p className="text-ink-soft">Completed collaborations</p>
            <p className="font-semibold">{profile.completedCollaborations}</p>
          </div>
          {profile.reliability.ratingCount === 0 ? <Badge tone="brand">Starts at 75 until you are rated</Badge> : null}
        </div>
        <p className="mt-3 text-xs text-ink-soft">Reliability is a smoothed average, so a single rating cannot make a newcomer outrank someone with a long, consistent record. Withdrawing from an accepted collaboration counts as a 1-star outcome.</p>
      </Panel>
      <BusinessPanel profile={profile} onSaved={setProfile} />
      <CapacityPanel profile={profile} onSaved={setProfile} />
      <SkillsPanel initial={profile.skills} suggestions={load.data.catalog} />
      <AvailabilityPanel initial={load.data.slots} />
    </div>
  );
}
