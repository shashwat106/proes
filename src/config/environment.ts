// Settings that differ between this computer and the live server. Read only here.
// Live: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SITE_URL are set; ALLOW_TEST_LOGINS never is.

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is not set. Add it to .env.local (this computer) or the server's settings.`);
  return value;
}

// Read inline (not through process.env[name]) so Next.js can put the public ones into the browser bundle.
export const SUPABASE_URL = required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
export const SUPABASE_ANON_KEY = required("NEXT_PUBLIC_SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

// Server only. Fixed public address of the app (for Google sign-in links); empty locally.
export const siteUrlSetting = () => process.env.SITE_URL?.trim().replace(/\/+$/, "") ?? "";
// Server only. The live server always has SITE_URL; this computer never does.
export const isLive = () => siteUrlSetting() !== "";
// Server only. Email + password test logins: on only when ALLOW_TEST_LOGINS=1 (this computer only).
export const testLoginsAllowed = () => process.env.ALLOW_TEST_LOGINS === "1";
