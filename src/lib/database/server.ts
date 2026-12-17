import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { authCookieName } from "@/lib/database/host";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/config/environment";

// A Supabase client that acts as the signed-in user, so every query is checked by the
// database's row-level security. There is no service-role key anywhere in the app.
export async function supabaseServer() {
  const cookieStore = await cookies();
  return createServerClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    {
      cookieOptions: { name: authCookieName },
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
