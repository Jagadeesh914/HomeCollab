import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { NotificationDto } from "@homecollab/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { timeAgo } from "../lib/format";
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

function NotificationDrawer({
  items,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
  onClose,
}: {
  items: NotificationDto[];
  unreadCount: number;
  onMarkRead: (item: NotificationDto) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label="Notifications"
      className="fixed inset-x-4 top-16 z-50 max-h-[75vh] overflow-y-auto rounded-2xl border border-line bg-white p-4 shadow-xl md:inset-x-auto md:left-64 md:top-4 md:ml-3 md:w-96"
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-line pb-2.5">
        <div>
          <h2 className="text-sm font-bold text-ink">Notifications</h2>
          <p className="text-xs text-ink-soft">{unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}</p>
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 ? (
            <button type="button" onClick={() => void onMarkAllRead()} className="text-xs font-semibold text-brand-700 hover:underline">
              Mark all read
            </button>
          ) : null}
          <button type="button" onClick={onClose} aria-label="Close notifications" className="rounded-lg p-1 text-ink-soft hover:bg-mist">
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-soft">No notifications yet. Activity on your orders and collaborations will appear here.</p>
      ) : (
        <ul className="space-y-2">
          {items.slice(0, 20).map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => void onMarkRead(n)}
                className={cx(
                  "w-full rounded-xl border p-3 text-left transition-colors",
                  n.readAt ? "border-line bg-white hover:bg-mist/60" : "border-brand-100 bg-brand-50/70 hover:bg-brand-50",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">{n.title}</p>
                  {!n.readAt ? <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-700" aria-label="Unread" /> : null}
                </div>
                <p className="mt-0.5 text-xs text-ink-soft">{n.body}</p>
                <p className="mt-1 text-[11px] text-ink-faint">{timeAgo(n.createdAt)}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePath();
  const { state, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const me = state.status === "authed" ? state.me : null;

  const loadNotifications = useCallback(async () => {
    if (!me) return;
    try {
      const res = await api.notifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // Ignore transient notification fetch errors so navigation never breaks.
    }
  }, [me]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications, path]);

  const markRead = async (n: NotificationDto) => {
    if (!n.readAt) {
      await api.markNotificationRead(n.id);
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setNotifOpen(false);
    if (n.link) navigate(n.link);
  };

  const markAllRead = async () => {
    await api.markAllNotificationsRead();
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((x) => (x.readAt ? x : { ...x, readAt: now })));
    setUnreadCount(0);
  };

  const signOut = async () => {
    setSigningOut(true);
    await logout();
    navigate("/", { replace: true });
  };

  return (
    <div className="min-h-screen md:flex">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand-700 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white">
        Skip to content
      </a>

      {/* Sidebar (desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-white md:flex">
        <div className="flex items-center justify-between px-5 py-5">
          <Link to="/app"><Logo /></Link>
          <button
            type="button"
            onClick={() => { setNotifOpen((o) => !o); void loadNotifications(); }}
            aria-label={`Notifications (${unreadCount} unread)`}
            className="relative rounded-lg p-2 text-ink-soft transition-colors hover:bg-mist hover:text-ink"
          >
            <Icon name="bell" className="h-5 w-5" />
            {unreadCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger-600 px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            ) : null}
          </button>
        </div>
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
          <button onClick={signOut} disabled={signingOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-ink-soft transition-colors hover:bg-mist">
            <Icon name="logout" className="h-4 w-4" />Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar (mobile) */}
        <header className="flex items-center justify-between border-b border-line bg-white px-4 py-3 md:hidden">
          <Link to="/app"><Logo /></Link>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => { setNotifOpen((o) => !o); void loadNotifications(); }}
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative rounded-lg p-2 text-ink-soft hover:bg-mist"
            >
              <Icon name="bell" />
              {unreadCount > 0 ? (
                <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </button>
            <button onClick={signOut} aria-label="Sign out" className="rounded-lg p-2 text-ink-soft hover:bg-mist"><Icon name="logout" /></button>
          </div>
        </header>

        {notifOpen ? (
          <NotificationDrawer
            items={notifications}
            unreadCount={unreadCount}
            onMarkRead={markRead}
            onMarkAllRead={markAllRead}
            onClose={() => setNotifOpen(false)}
          />
        ) : null}

        <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-6 sm:px-6 md:pb-12 md:pt-10">
          {me?.isSynthetic ? (
            <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-saffron-200 bg-saffron-50 px-4 py-2.5 text-xs text-saffron-800">
              <span>
                <strong>Demo mode (isolated sandbox):</strong> You are signed into a seeded synthetic account. Demo partners, orders, and analytics are isolated from real user accounts.
              </span>
              <Link to="/app/profile" className="font-semibold underline">View profile</Link>
            </div>
          ) : null}
          {children}
        </main>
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
