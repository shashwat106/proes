import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { authCookieName } from "@/lib/database/host";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isLive } from "@/config/environment";
import { clientIp } from "@/lib/request/client-ip";

// A Supabase client that acts as the signed-in user, so every query is checked by the
// database's row-level security. There is no service-role key anywhere in the app.
// It carries the person's own address, which the database keeps with each logged change and sign-in.
export async function supabaseServer() {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const ip = clientIp((name) => requestHeaders.get(name), isLive());
  return createServerClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    {
      cookieOptions: { name: authCookieName },
      ...(ip && { global: { headers: { "x-client-ip": ip } } }),
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component: the proxy refreshes the session instead.
          }
        },
      },
    },
  );
}
