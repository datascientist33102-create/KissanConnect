// Stands in for src/lib/firebase.ts in `vite build --mode e2e` only, so browser tests can sign
// in without a real Firebase project. The matching server is backend/tests/e2e_server.py.
import type { User } from "firebase/auth";
import type { PasswordNeed } from "../src/lib/firebase";
import type { Service } from "../src/lib/services";

const KEY = "e2e-user";
let listener: (user: User | null) => void = () => undefined;

function current(): User | null {
  const uid = localStorage.getItem(KEY);
  if (!uid) return null;
  // Accounts made with the button of a service have no password.
  const service = uid.startsWith("google-") ? "google.com" : "password";
  const providerData = [{ providerId: service }];
  return { uid, email: `${uid}@example.com`, emailVerified: true, providerData, getIdToken: async () => uid } as User;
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
export async function register(email: string, password: string) {
  if (email.startsWith("taken")) throw { code: "auth/email-already-in-use" };
  if (password === "too-simple") throw { code: "auth/password-does-not-meet-requirements" };
  const uid = email.split("@")[0];
  become(uid);
  return uid;
}
export const passwordNeeds = async (): Promise<PasswordNeed[]> => [{ need: "upper" }, { need: "number" }];
/** Google makes a new account. Every other service is not switched on. */
export async function signInWith(service: Service) {
  if (service !== "google") throw { code: "auth/operation-not-allowed" };
  const uid = `google-${crypto.randomUUID()}`;
  become(uid);
  return { uid, name: "Bilal Ahmad", isNew: true };
}
export const confirmWith = async (user: User) => user.uid;
export const resetPassword = async () => undefined;
export const verifyEmail = async () => undefined;
export const leave = async () => become(null);
export async function confirmPassword(user: User, password: string) {
  if (password !== "correct-password") throw { code: "auth/invalid-credential" };
  return user.uid;
}
