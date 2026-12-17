import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { MeDto } from "@homecollab/shared";
import { api, ApiError, type RegisterBody } from "./api";

type AuthState = { status: "loading" } | { status: "anon" } | { status: "authed"; me: MeDto };

interface AuthContextValue {
  state: AuthState;
  login(email: string, password: string, onSuccess?: () => void): Promise<void>;
  register(body: RegisterBody, onSuccess?: () => void): Promise<void>;
  logout(): Promise<void>;
  /** Re-reads the signed-in user (after the business name changes, for example). */
  refresh(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const epochRef = useRef(0);

  const refresh = useCallback(async () => {
    const epoch = epochRef.current;
    try {
      const { me } = await api.me();
      if (epoch === epochRef.current) setState({ status: "authed", me });
    } catch (err) {
      if (epoch !== epochRef.current) return;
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
      async login(email, password, onSuccess) {
        const { me } = await api.login(email, password);
        epochRef.current++;
        // Flush auth state and navigation together on SyncLane: useSyncExternalStore in
        // Router schedules SyncLane on popstate, whereas an async setState defaults to
        // DefaultLane and would otherwise lag behind, causing Protected -> /login -> /app.
        flushSync(() => {
          setState({ status: "authed", me });
          onSuccess?.();
        });
      },
      async register(body, onSuccess) {
        const { me } = await api.register(body);
        epochRef.current++;
        flushSync(() => {
          setState({ status: "authed", me });
          onSuccess?.();
        });
      },
      async logout() {
        epochRef.current++;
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
