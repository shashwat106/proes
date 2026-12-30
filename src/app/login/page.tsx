import Image from "next/image";
import { signInWithGoogle } from "@/features/authentication/auth.actions";
import TestLogin from "@/features/authentication/components/TestLogin";
import { testLoginsAllowed } from "@/config/environment";

export default async function Login({ searchParams }: { searchParams: Promise<{ no_access?: string; error?: string }> }) {
  const sp = await searchParams;
  const tests = testLoginsAllowed();
  return (
    <main className="login">
      <div className="card">
        <div className="brand" style={{ marginBottom: 22 }}>
          <Image src="/brand/acupro-consulting-logo.png" alt="Acupro Consulting" width={150} height={66} priority />
        </div>
        <h1 style={{ fontSize: 24 }}>Sign in</h1>
        <p className="meta" style={{ margin: "8px 0 22px" }}>Use your firm Google account.</p>
        {sp.no_access && <p className="err" style={{ marginBottom: 14 }}>Your account has no access yet. Ask an admin to give you a level.</p>}
        {sp.error && <p className="err" style={{ marginBottom: 14 }}>Sign-in didn&apos;t work. Only firm accounts can sign in.</p>}
        <form action={signInWithGoogle}>
          <button className="btn gbtn" type="submit">
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.5 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6.1C12.3 13.6 17.7 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z" />
              <path fill="#FBBC05" d="M10.4 28.6A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.1.8-4.6l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.8-6.1z" />
              <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.7-4.1-13.6-9.9l-7.8 6.1C6.6 42.6 14.6 48 24 48z" />
            </svg>
            Continue with Google
          </button>
        </form>
        <p className="sm" style={{ marginTop: 14 }}>For security, the time, IP address and device of each sign-in are recorded.</p>
        {tests && <TestLogin />}
      </div>
    </main>
  );
}
