import type { User } from "firebase/auth";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { firebaseReady } from "../lib/firebaseConfig";

type AuthState = { status: "loading" | "ready"; user: User | null };
const AuthContext = createContext<AuthState>({ status: "ready", user: null });

const HAD_ACCOUNT = "kc-had-account";

/** Somebody who never signed in here sees the page first; the sign-in code follows when idle. */
function whenNeeded(): Promise<unknown> {
  if (localStorage.getItem(HAD_ACCOUNT) || typeof requestIdleCallback === "undefined")
    return Promise.resolve();
  return new Promise((done) => requestIdleCallback(done, { timeout: 2000 }));
}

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
    whenNeeded()
      .then(() => import("../lib/firebase"))
      .then(({ watchUser }) => {
        if (!active) return;
        stop = watchUser((user) => {
          if (user) localStorage.setItem(HAD_ACCOUNT, "yes");
          setState({ status: "ready", user });
        });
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
