import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/database/server";
import type { Me, Role } from "@/types";

// Who is signed in, checked with the sign-in server. cache(): the layout and the page share one check per request.
export const getMe = cache(async (): Promise<Me | null> => {
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return null;
  const { data } = await db.from("profiles").select("id,email,full_name,role,active,left_at,developer").eq("id", auth.user.id).single();
  return (data as Me) ?? null;
});

// For pages: signed in, active, with a level, and not past their last working day (left_at is when access ends).
export async function requireMe(allowed?: Role[]): Promise<Me & { role: Role }> {
  const me = await getMe();
  if (!me) redirect("/login");
  if (!me.active || !me.role || (me.left_at && new Date(me.left_at) <= new Date())) redirect("/login?no_access=1");
  if (allowed && !allowed.includes(me.role)) redirect("/");
  return me as Me & { role: Role };
}

export const ROLE_LABEL: Record<Role, string> = {
  partner: "Partner",
  admin: "Admin",
  senior: "Senior",
  member: "Team member",
};
