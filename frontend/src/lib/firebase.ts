import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { firebaseConfig } from "./firebaseConfig";

// Not getAuth(): that also loads Google's pop-up scripts, which this site does not use.
const auth = initializeAuth(initializeApp(firebaseConfig), {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
});

export const watchUser = (listener: (user: User | null) => void) =>
  onAuthStateChanged(auth, listener);
export const signIn = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);
export async function register(email: string, password: string) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  // The account exists even if this email fails; it can be sent again from the account page.
  await sendEmailVerification(user).catch(() => undefined);
}
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);
export const verifyEmail = (user: User) => sendEmailVerification(user);
export const leave = () => signOut(auth);
export async function confirmPassword(user: User, password: string) {
  await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email ?? "", password),
  );
  return user.getIdToken(true);
}
