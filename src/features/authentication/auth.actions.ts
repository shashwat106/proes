"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/database/server";
import { siteUrl } from "@/lib/authentication/site-url";
import { testLoginsAllowed } from "@/config/environment";

export async function signInWithGoogle() {
  const db = await supabaseServer();
  const { data, error } = await db.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await siteUrl()}/auth/callback`, queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) redirect("/login?error=google");
  redirect(data.url);
}

// Local testing only. Switched off unless ALLOW_TEST_LOGINS=1 (never set it in production).
export async function signInWithPassword(_: unknown, form: FormData) {
  if (!testLoginsAllowed()) return { error: "Test logins are switched off." };
  const db = await supabaseServer();
  const { error } = await db.auth.signInWithPassword({
    email: String(form.get("email") ?? ""),
    password: String(form.get("password") ?? ""),
  });
  if (error) return { error: "Email or password is wrong." };
  redirect("/");
}

export async function signOut() {
  const db = await supabaseServer();
  await db.auth.signOut();
  redirect("/login");
}
