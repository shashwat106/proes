"use client";
import { useActionState, useState } from "react";
import { signInWithPassword } from "@/features/authentication/auth.actions";

const ACCOUNTS = [
  ["vikram@acupro.in", "Partner, Teams A and B"],
  ["neha@acupro.in", "Admin"],
  ["arjun@acupro.in", "Senior, Teams A and D"],
  ["riya@acupro.in", "Member, Team A"],
];

export default function TestLogin() {
  const [state, action, busy] = useActionState(signInWithPassword, null);
  const [email, setEmail] = useState("");
  return (
    <>
      <div className="or">Test logins (this computer only)</div>
      <form action={action} className="stack" style={{ gap: 12 }}>
        <div className="bar" style={{ gap: 6 }}>
          {ACCOUNTS.map(([e, l]) => (
            <button key={e} type="button" className="btn o s" onClick={() => setEmail(e)} title={e}>{l}</button>
          ))}
        </div>
        <input className="in" name="email" type="email" aria-label="Email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className="in" name="password" type="password" aria-label="Password" placeholder="Password" defaultValue="demo123" required />
        {state?.error && <p className="err">{state.error}</p>}
        <button className="btn" type="submit" disabled={busy}>Sign in</button>
      </form>
    </>
  );
}
