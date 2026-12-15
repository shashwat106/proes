"use client";
import { createBrowserClient } from "@supabase/ssr";
import { authCookieName, supabaseUrlForBrowser } from "./host";

export function supabaseBrowser() {
  return createBrowserClient(supabaseUrlForBrowser(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: { name: authCookieName },
  });
}
