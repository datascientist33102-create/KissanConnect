import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  FacebookAuthProvider,
  getAdditionalUserInfo,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  OAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  TwitterAuthProvider,
  validatePassword,
  type User,
} from "firebase/auth";
import { firebaseConfig } from "./firebaseConfig";
import type { Service } from "./services";

// Not getAuth(): that also loads Google's pop-up scripts on every visit. Here they load only when
// somebody presses the button of another service, because the popup functions below ask for them.
const auth = initializeAuth(initializeApp(firebaseConfig), {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
});

export const watchUser = (listener: (user: User | null) => void) =>
  onAuthStateChanged(auth, listener);
export const signIn = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);
/** Returns the id of the new account. */
export async function register(email: string, password: string) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  // The account exists even if this email fails; it can be sent again from the account page.
  await sendEmailVerification(user).catch(() => undefined);
  return user.uid;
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

export type PasswordNeed = { need: "min" | "max" | "lower" | "upper" | "number" | "sign"; value?: number };

/** What a refused password lacks, by the rules that are set in the Firebase project. */
export async function passwordNeeds(password: string): Promise<PasswordNeed[]> {
  const check = await validatePassword(auth, password);
  const { minPasswordLength, maxPasswordLength } = check.passwordPolicy.customStrengthOptions;
  const rules: [boolean | undefined, PasswordNeed][] = [
    [check.meetsMinPasswordLength, { need: "min", value: minPasswordLength }],
    [check.meetsMaxPasswordLength, { need: "max", value: maxPasswordLength }],
    [check.containsLowercaseLetter, { need: "lower" }],
    [check.containsUppercaseLetter, { need: "upper" }],
    [check.containsNumericCharacter, { need: "number" }],
    [check.containsNonAlphanumericCharacter, { need: "sign" }],
  ];
  return rules.filter(([met]) => met === false).map(([, need]) => need);
}

function providerOf(service: Service) {
  if (service === "google") {
    // Several people may share one phone, so Google always asks which account.
    return new GoogleAuthProvider().setCustomParameters({ prompt: "select_account" });
  }
  if (service === "facebook") return new FacebookAuthProvider();
  if (service === "x") return new TwitterAuthProvider();
  return new OAuthProvider(service === "microsoft" ? "microsoft.com" : "apple.com");
}

export async function signInWith(service: Service) {
  const result = await signInWithPopup(auth, providerOf(service), browserPopupRedirectResolver);
  const { uid, displayName } = result.user;
  return { uid, name: displayName ?? "", isNew: getAdditionalUserInfo(result)?.isNewUser ?? false };
}
/** For people without a password: the window of their service shows again that it is them. */
export async function confirmWith(user: User, service: Service) {
  await reauthenticateWithPopup(user, providerOf(service), browserPopupRedirectResolver);
  return user.getIdToken(true);
}
