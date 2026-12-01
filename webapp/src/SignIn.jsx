import { useState } from "react";
import { getSupabase, isConfigured } from "./auth.js";
import { Orb } from "./ui.jsx";

export function SignIn({ initialError = "" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState("link");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(initialError);
  const configured = isConfigured();

  async function submit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!configured) return;
    setBusy(true);
    try {
      const supabase = getSupabase();
      if (mode === "code") {
        const { error: verifyError } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
        if (verifyError) throw verifyError;
        return;
      }
      if (mode === "password") {
        const action = creating
          ? supabase.auth.signUp({ email: email.trim(), password })
          : supabase.auth.signInWithPassword({ email: email.trim(), password });
        const { data, error: passwordError } = await action;
        if (passwordError) throw passwordError;
        if (creating && !data.session) setNotice("Check your email to confirm the account, then sign in.");
        return;
      }
      const { error: linkError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin },
      });
      if (linkError) throw linkError;
      setNotice("Check your email for the sign-in link. Open it in this browser.");
    } catch (err) {
      setError(err.message || "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-6 py-16 text-fg">
      <div className="flex w-full max-w-md flex-col items-center gap-6 text-center">
        <Orb size="lg" />
        <div className="space-y-2">
          <h1 className="font-display text-4xl italic tracking-tight">Oneura</h1>
          <p className="text-sm leading-relaxed text-muted">A synthetic mind. Sign in so the diary is yours, and only yours.</p>
        </div>
        {configured ? (
          <form onSubmit={submit} className="flex w-full flex-col gap-3 text-left">
            <label className="text-xs tracking-[0.14em] text-subtle uppercase" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-11 rounded-lg bg-elevated px-3 text-sm text-fg shadow-[var(--shadow-border)] focus:ring-2 focus:ring-accent/50 focus:outline-none"
            />
            {mode === "password" ? (
              <input
                type="password"
                required
                minLength={6}
                aria-label="Password"
                autoComplete={creating ? "new-password" : "current-password"}
                placeholder="Password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-11 rounded-lg bg-elevated px-3 text-sm text-fg shadow-[var(--shadow-border)] focus:ring-2 focus:ring-accent/50 focus:outline-none"
              />
            ) : null}
            {mode === "code" ? (
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label="Email code"
                required
                placeholder="Email code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className="h-11 rounded-lg bg-elevated px-3 text-sm text-fg shadow-[var(--shadow-border)] focus:ring-2 focus:ring-accent/50 focus:outline-none"
              />
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="mt-1 inline-flex h-11 items-center justify-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-40"
            >
              {busy ? "Working…" : mode === "link" ? "Send magic link" : mode === "code" ? "Enter code" : creating ? "Create account" : "Sign in"}
            </button>
            <div className="flex flex-col gap-2 text-center text-sm text-muted">
              {mode !== "link" ? (
                <button type="button" className="hover:text-fg" onClick={() => setMode("link")}>
                  Use a magic link
                </button>
              ) : (
                <button type="button" className="hover:text-fg" onClick={() => setMode("password")}>
                  Use a password instead
                </button>
              )}
              {mode === "password" ? (
                <button type="button" className="hover:text-fg" onClick={() => setCreating((value) => !value)}>
                  {creating ? "I already have an account" : "Create an account"}
                </button>
              ) : (
                <button type="button" className="hover:text-fg" onClick={() => setMode("code")}>
                  I have a code
                </button>
              )}
            </div>
          </form>
        ) : (
          <p className="max-w-sm text-sm leading-relaxed text-muted">
            Sign-in is not configured on this server yet. Add the Supabase URL and anon key, then restart.
          </p>
        )}
        {notice ? <p className="text-sm text-fg">{notice}</p> : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <p className="text-xs leading-relaxed text-subtle">The mind stays quiet until you are signed in. Nothing is sent to the model before that.</p>
      </div>
    </div>
  );
}
