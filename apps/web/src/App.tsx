import type { ReactNode } from "react";
import { AppShell } from "./components/shell";
import { LoadingBlock } from "./components/ui";
import { useAuth } from "./lib/auth";
import { Redirect, Router, type RouteDef } from "./lib/router";
import { Analytics } from "./pages/Analytics";
import { Collaborations } from "./pages/Collaborations";
import { Dashboard } from "./pages/Dashboard";
import { Landing } from "./pages/Landing";
import { ForgotPassword, Login, Register, ResetPassword, VerifyEmail } from "./pages/AuthPages";
import { NewOrder } from "./pages/NewOrder";
import { NotFound } from "./pages/NotFound";
import { OrderDetail } from "./pages/OrderDetail";
import { Orders } from "./pages/Orders";
import { Profile } from "./pages/Profile";

function Protected({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  if (state.status === "loading") return <div className="grid min-h-screen place-items-center"><LoadingBlock label="Loading your workspace" /></div>;
  if (state.status === "anon") return <Redirect to="/login" />;
  return <AppShell>{children}</AppShell>;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  if (state.status === "authed") return <Redirect to="/app" />;
  return <>{children}</>;
}

const routes: RouteDef[] = [
  { path: "/", render: () => <Landing /> },
  { path: "/login", render: () => <GuestOnly><Login /></GuestOnly> },
  { path: "/register", render: () => <GuestOnly><Register /></GuestOnly> },
  { path: "/forgot-password", render: () => <GuestOnly><ForgotPassword /></GuestOnly> },
  { path: "/reset-password", render: () => <ResetPassword /> },
  { path: "/verify-email", render: () => <VerifyEmail /> },
  { path: "/app", render: () => <Protected><Dashboard /></Protected> },
  { path: "/app/orders", render: () => <Protected><Orders /></Protected> },
  { path: "/app/orders/new", render: () => <Protected><NewOrder /></Protected> },
  { path: "/app/orders/:id", render: (p) => <Protected><OrderDetail id={p["id"]!} /></Protected> },
  { path: "/app/collaborations", render: () => <Protected><Collaborations /></Protected> },
  { path: "/app/analytics", render: () => <Protected><Analytics /></Protected> },
  { path: "/app/profile", render: () => <Protected><Profile /></Protected> },
];

export function App() {
  return <Router routes={routes} notFound={<NotFound />} />;
}
