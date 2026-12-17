import { useState, type ReactNode } from "react";
import { useAuth } from "../lib/auth";
import { Link, navigate, usePath } from "../lib/router";
import { Icon, type IconName } from "./icons";
import { cx } from "./ui";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill={light ? "#ffffff" : "#26308a"} />
        <circle cx="12" cy="16" r="6" fill={light ? "#26308a" : "#ffffff"} />
        <circle cx="21" cy="16" r="6" fill="#e0a010" fillOpacity=".92" />
      </svg>
      <span className={cx("font-display text-xl font-bold tracking-tight", light ? "text-white" : "text-ink")}>HomeCollab</span>
    </span>
  );
}

const NAV: Array<{ to: string; label: string; icon: IconName }> = [
  { to: "/app", label: "Dashboard", icon: "home" },
  { to: "/app/orders", label: "Orders", icon: "orders" },
  { to: "/app/collaborations", label: "Collaborations", icon: "people" },
  { to: "/app/analytics", label: "Analytics", icon: "chart" },
  { to: "/app/profile", label: "Profile", icon: "user" },
];

function isActive(path: string, to: string) {
  return to === "/app" ? path === "/app" : path === to || path.startsWith(`${to}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePath();
  const { state, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const me = state.status === "authed" ? state.me : null;

  const signOut = async () => {
    setSigningOut(true);
    await logout();
    navigate("/", { replace: true });
  };

  return (
    <div className="min-h-screen md:flex">
      {/* Sidebar (desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-white md:flex">
        <div className="px-5 py-5"><Link to="/app"><Logo /></Link></div>
        <nav className="flex-1 space-y-1 px-3" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} aria-current={isActive(path, n.to) ? "page" : undefined}
              className={cx("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors", isActive(path, n.to) ? "bg-brand-50 text-brand-700" : "text-ink-soft hover:bg-mist hover:text-ink")}>
              <Icon name={n.icon} />{n.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-line p-4">
          <div className="mb-3 min-w-0">
            <p className="truncate text-sm font-bold">{me?.businessName ?? "..."}</p>
            <p className="truncate text-xs text-ink-soft">{me?.email}</p>
            {me?.isSynthetic ? <span className="mt-1 inline-block rounded-full bg-saffron-50 px-2 py-0.5 text-xs font-semibold text-saffron-700">Demo account</span> : null}
          </div>
          <button onClick={signOut} disabled={signingOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-mist">
            <Icon name="logout" className="h-4 w-4" />Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar (mobile) */}
        <header className="flex items-center justify-between border-b border-line bg-white px-4 py-3 md:hidden">
          <Link to="/app"><Logo /></Link>
          <button onClick={signOut} aria-label="Sign out" className="rounded-lg p-2 text-ink-soft hover:bg-mist"><Icon name="logout" /></button>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-6 sm:px-6 md:pb-12 md:pt-10">{children}</main>
        {/* Bottom tabs (mobile) */}
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-white md:hidden">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} aria-current={isActive(path, n.to) ? "page" : undefined}
              className={cx("flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold", isActive(path, n.to) ? "text-brand-700" : "text-ink-faint")}>
              <Icon name={n.icon} className="h-5 w-5" />{n.label === "Collaborations" ? "Collabs" : n.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
