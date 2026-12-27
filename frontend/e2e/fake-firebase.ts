// Stands in for src/lib/firebase.ts in `vite build --mode e2e` only, so browser tests can sign
// in without a real Firebase project. The matching server is backend/tests/e2e_server.py.
import type { User } from "firebase/auth";

const KEY = "e2e-user";
let listener: (user: User | null) => void = () => undefined;

function current(): User | null {
  const uid = localStorage.getItem(KEY);
  if (!uid) return null;
  return { uid, email: `${uid}@example.com`, emailVerified: true, getIdToken: async () => uid } as User;
}
function become(uid: string | null) {
  if (uid) localStorage.setItem(KEY, uid);
  else localStorage.removeItem(KEY);
  listener(current());
}

export const watchUser = (next: (user: User | null) => void) => {
  listener = next;
  queueMicrotask(() => next(current()));
  return () => undefined;
};
export async function signIn(email: string, password: string) {
  if (password !== "correct-password") throw { code: "auth/invalid-credential" };
  become(email.split("@")[0]);
}
export const register = signIn;
export const resetPassword = async () => undefined;
export const verifyEmail = async () => undefined;
export const leave = async () => become(null);
export async function confirmPassword(user: User, password: string) {
  if (password !== "correct-password") throw { code: "auth/invalid-credential" };
  return user.uid;
}
