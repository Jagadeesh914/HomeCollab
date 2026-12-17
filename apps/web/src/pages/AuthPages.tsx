import { useState, type FormEvent, type ReactNode } from "react";
import { CITY_PRESETS } from "@homecollab/shared";
import { Logo } from "../components/shell";
import { Button, InlineAlert, SelectInput, TextInput } from "../components/ui";
import { ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Link, navigate } from "../lib/router";

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[0.9fr_1.1fr]">
      <aside className="hidden flex-col justify-between bg-brand-900 p-10 text-white lg:flex">
        <Link to="/"><Logo light /></Link>
        <div>
          <p className="font-display text-4xl font-bold leading-tight">Orders bigger than your kitchen are a chance to collaborate.</p>
          <p className="mt-4 max-w-md text-brand-200">Find partners who really can take the work, and see why each one was ranked.</p>
        </div>
        <p className="text-sm text-brand-200">Demo accounts and data are synthetic and labeled as such.</p>
      </aside>
      <main className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden"><Link to="/"><Logo /></Link></div>
          <h1 className="text-3xl font-bold">{title}</h1>
          <p className="mt-1.5 text-sm text-ink-soft">{subtitle}</p>
          <div className="mt-7">{children}</div>
          <p className="mt-6 text-center text-sm text-ink-soft">{footer}</p>
        </div>
      </main>
    </div>
  );
}

export function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password, () => navigate("/app", { replace: true }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to manage your orders and collaborations." footer={<>New here? <Link to="/register" className="font-semibold text-brand-700 hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? <InlineAlert tone="error">{error}</InlineAlert> : null}
        <TextInput label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextInput label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" size="lg" loading={busy} className="w-full">Sign in</Button>
      </form>
      <div className="mt-6 rounded-xl border border-saffron-100 bg-saffron-50 p-4 text-sm">
        <p className="font-semibold text-saffron-700">Trying the demo?</p>
        <p className="mt-1 text-ink-soft">If the demo data has been seeded, you can sign in as the demo requester with the credentials in the README.</p>
        <button type="button" className="mt-2 font-semibold text-brand-700 hover:underline" onClick={() => { setEmail("demo.requester@demo.homecollab.test"); setPassword("Demo@12345"); }}>
          Fill in the demo sign-in
        </button>
      </div>
    </AuthLayout>
  );
}

export function Register() {
  const { register } = useAuth();
  const [form, setForm] = useState({ businessName: "", ownerName: "", email: "", password: "", city: CITY_PRESETS[0].name, capacityUnits: "20" });
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const preset = CITY_PRESETS.find((c) => c.name === form.city) ?? CITY_PRESETS[0];

  const useMyLocation = () => {
    if (!navigator.geolocation) return setError("Your browser does not support location lookup. The city centre will be used.");
    navigator.geolocation.getCurrentPosition(
      (p) => setCoords({ lat: Math.round(p.coords.latitude * 1000) / 1000, lng: Math.round(p.coords.longitude * 1000) / 1000 }),
      () => setError("Could not read your location. The city centre will be used."),
      { timeout: 8000 },
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await register(
        {
          email: form.email, password: form.password, businessName: form.businessName, ownerName: form.ownerName, city: form.city,
          lat: coords?.lat ?? preset.lat, lng: coords?.lng ?? preset.lng, capacityUnits: Math.max(0, Math.round(Number(form.capacityUnits) || 0)),
        },
        () => navigate("/app/profile", { replace: true }),
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? "Please fix the highlighted fields." : err.message);
      } else setError("Could not create your account. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="Takes about a minute. You can finish your profile afterwards." footer={<>Already registered? <Link to="/login" className="font-semibold text-brand-700 hover:underline">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? <InlineAlert tone="error">{error}</InlineAlert> : null}
        <TextInput label="Business name" required value={form.businessName} onChange={set("businessName")} error={fields["businessName"]} placeholder="e.g. Meera's Cake Studio" />
        <TextInput label="Your name" required value={form.ownerName} onChange={set("ownerName")} error={fields["ownerName"]} autoComplete="name" />
        <TextInput label="Email" type="email" required value={form.email} onChange={set("email")} error={fields["email"]} autoComplete="email" />
        <TextInput label="Password" type="password" required value={form.password} onChange={set("password")} error={fields["password"]} autoComplete="new-password" hint="At least 8 characters." />
        <SelectInput label="City" value={form.city} onChange={set("city")} error={fields["city"]}>
          {CITY_PRESETS.map((c) => <option key={c.name}>{c.name}</option>)}
        </SelectInput>
        <div className="-mt-2 text-sm text-ink-soft">
          {coords ? <>Using your device location (rounded to about 100 m). </> : <>Using the centre of {form.city}. </>}
          <button type="button" onClick={useMyLocation} className="font-semibold text-brand-700 hover:underline">Use my device location instead</button>
        </div>
        <TextInput label="How many units can you make per order cycle?" type="number" min={0} value={form.capacityUnits} onChange={set("capacityUnits")} error={fields["capacityUnits"]} hint="For example, cakes per week. You can change this any time." />
        <Button type="submit" size="lg" loading={busy} className="w-full">Create account</Button>
      </form>
    </AuthLayout>
  );
}
