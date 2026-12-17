import { SUPABASE_URL as ENV_URL } from "@/config/environment";

// Opening the app from another device on the same Wi-Fi (http://<laptop address>:3000).
// The local database runs on this laptop at 127.0.0.1, which to a phone or second laptop means
// "this device". So in the browser, 127.0.0.1 / localhost becomes whatever address the visitor typed.
// On a real server the database address is not local, and nothing here changes it.
const LOCAL = /^(127\.0\.0\.1|localhost)$/;

// Supabase names the sign-in cookie after the database address. Fix the name so the browser and the
// server read the same cookie whichever address the browser used.
export const authCookieName = `sb-${new URL(ENV_URL).hostname.split(".")[0]}-auth-token`;

export function forThisHost(url: string): string {
  if (typeof window === "undefined") return url;
  const u = new URL(url);
  if (!LOCAL.test(u.hostname) || LOCAL.test(window.location.hostname)) return url;
  u.hostname = window.location.hostname;
  return u.toString();
}

export const supabaseUrlForBrowser = () => forThisHost(ENV_URL).replace(/\/$/, "");
