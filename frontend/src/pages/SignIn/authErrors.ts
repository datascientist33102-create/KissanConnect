const KEYS: Record<string, string> = {
  "auth/invalid-credential": "wrong",
  "auth/wrong-password": "wrong",
  "auth/user-not-found": "wrong",
  "auth/invalid-email": "email",
  "auth/email-already-in-use": "taken",
  "auth/weak-password": "weak",
  "auth/password-does-not-meet-requirements": "weak",
  "auth/too-many-requests": "busy",
  "auth/network-request-failed": "network",
  "auth/timeout": "network",
  "auth/popup-blocked": "blocked",
  "auth/account-exists-with-different-credential": "otherWay",
  "auth/user-mismatch": "mismatch",
  "auth/operation-not-allowed": "off",
  "auth/admin-restricted-operation": "off",
  "auth/unauthorized-domain": "off",
};
// Somebody closed the window of the other service, or pressed a button twice. That is no fault.
const CLOSED = ["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"];

/** The key of the sentence under `authErrors`. Undefined when there is nothing to say. */
export function authErrorKey(failure: unknown): string | undefined {
  const code = (failure as { code?: string } | null)?.code ?? "";
  return CLOSED.includes(code) ? undefined : (KEYS[code] ?? "other");
}
