import { useState } from "react";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { auth, firebaseReady } from "../firebase";
import { PageShell, Notice } from "./Weather";

export default function Account({ user, onAuthChange }) {
  const [mode, setMode] = useState("login"); const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event) { event.preventDefault(); setBusy(true); setError(""); try { if (mode === "register") await createUserWithEmailAndPassword(auth, email.trim(), password); else await signInWithEmailAndPassword(auth, email.trim(), password); } catch (err) { setError(err.message.replace("Firebase: ", "").replace(/ \(auth\/[^)]+\)\.?/, "")); } finally { setBusy(false); } }
  return <PageShell eyebrow="YOUR ACCOUNT" title={user ? "Account ready" : "Sign in to KissanConnect"} intro="Sign in to use the advisor and its saved chat history.">
    {!firebaseReady && <Notice kind="warning">Firebase client settings are missing. Add the VITE_FIREBASE_* values from your Firebase web app to the ignored local .env file.</Notice>}
    {error && <Notice kind="error">{error}</Notice>}
    {user ? <div className="form-card account-card"><h2>Signed in</h2><p>{user.email}</p><button className="button button-soft" onClick={async () => { await signOut(auth); onAuthChange(null); }}>Sign out</button></div> : <form className="form-card account-card" onSubmit={submit}><h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2><label>Email<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label>Password<input type="password" minLength="8" autoComplete={mode === "login" ? "current-password" : "new-password"} required value={password} onChange={(event) => setPassword(event.target.value)} /></label><button className="button button-primary" disabled={!firebaseReady || busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</button><button type="button" className="text-button mode-toggle" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "Need an account? Create one" : "Already registered? Sign in"}</button></form>}
  </PageShell>;
}
