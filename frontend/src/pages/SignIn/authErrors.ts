const KEYS: Record<string, string> = {
  "auth/invalid-credential": "wrong",
  "auth/wrong-password": "wrong",
  "auth/user-not-found": "wrong",
  "auth/invalid-email": "wrong",
  "auth/email-already-in-use": "taken",
  "auth/weak-password": "weak",
  "auth/too-many-requests": "busy",
  "auth/network-request-failed": "network",
};

export function authErrorKey(failure: unknown): string {
  return KEYS[(failure as { code?: string } | null)?.code ?? ""] ?? "other";
}
