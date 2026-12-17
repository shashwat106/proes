import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authCookieName } from "@/lib/database/host";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/config/environment";

// Refreshes the sign-in session on every request and sends signed-out visitors to /login.
// This is only a convenience: the real access checks are in the database.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    {
      cookieOptions: { name: authCookieName },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  // getClaims refreshes an expiring session, then checks the token's signature locally (no call to the sign-in
  // server on every request). Pages still confirm the person with the sign-in server (requireMe), and the
  // database checks the token on every query.
  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  const open = path.startsWith("/login") || path.startsWith("/auth");
  if (!data?.claims && !open) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // A refused Google sign-in (say, a personal Gmail) can come back to any page with ?error=...: keep it, so the
    // sign-in page says why instead of showing nothing.
    url.search = request.nextUrl.searchParams.has("error") ? "?error=google" : "";
    return NextResponse.redirect(url);
  }
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "same-origin");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/).*)"],
};
