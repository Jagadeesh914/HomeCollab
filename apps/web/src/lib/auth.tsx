import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MeDto } from "@homecollab/shared";
import { api, ApiError, type RegisterBody } from "./api";

type AuthState = { status: "loading" } | { status: "anon" } | { status: "authed"; me: MeDto };

interface AuthContextValue {
  state: AuthState;
  login(email: string, password: string): Promise<void>;
  register(body: RegisterBody): Promise<void>;
  logout(): Promise<void>;
  /** Re-reads the signed-in user (after the business name changes, for example). */
  refresh(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  const refresh = useCallback(async () => {
    try {
      const { me } = await api.me();
      setState({ status: "authed", me });
    } catch (err) {
      // 401 simply means "not signed in". Other failures are treated the same so the UI stays usable.
      if (!(err instanceof ApiError) || err.status !== 401) console.warn("Could not check session", err);
      setState({ status: "anon" });
    }
  }, []);

  useEffect(() => void refresh(), [refresh]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      refresh,
      async login(email, password) {
        const { me } = await api.login(email, password);
        setState({ status: "authed", me });
      },
      async register(body) {
        const { me } = await api.register(body);
        setState({ status: "authed", me });
      },
      async logout() {
        await api.logout().catch(() => undefined);
        setState({ status: "anon" });
      },
    }),
    [state, refresh],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
