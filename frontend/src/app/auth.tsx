import type { User } from "firebase/auth";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { firebaseReady } from "../lib/firebaseConfig";

type AuthState = { status: "loading" | "ready"; user: User | null };
const AuthContext = createContext<AuthState>({ status: "ready", user: null });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    status: firebaseReady ? "loading" : "ready",
    user: null,
  });

  useEffect(() => {
    if (!firebaseReady) return undefined;
    let stop: (() => void) | undefined;
    let active = true;
    // Loaded on demand: the SDK is large and most pages work without an account.
    import("../lib/firebase")
      .then(({ watchUser }) => {
        if (active) stop = watchUser((user) => setState({ status: "ready", user }));
      })
      .catch(() => {
        if (active) setState({ status: "ready", user: null });
      });
    return () => {
      active = false;
      stop?.();
    };
  }, []);

  const value = useMemo(() => state, [state]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
export { AuthContext };
