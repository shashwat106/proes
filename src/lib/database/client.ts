"use client";
import { createBrowserClient } from "@supabase/ssr";
import { authCookieName, supabaseUrlForBrowser } from "@/lib/database/host";
import { SUPABASE_ANON_KEY } from "@/config/environment";

export function supabaseBrowser() {
  return createBrowserClient(supabaseUrlForBrowser(), SUPABASE_ANON_KEY, {
    cookieOptions: { name: authCookieName },
  });
}
