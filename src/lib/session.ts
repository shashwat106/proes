import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";

export type Role = "partner" | "admin" | "manager" | "member";
export type Me = { id: string; email: string; full_name: string; role: Role | null; active: boolean; left_at: string | null };

export async function getMe(): Promise<Me | null> {
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return null;
  const { data } = await db.from("profiles").select("id,email,full_name,role,active,left_at").eq("id", auth.user.id).single();
  return (data as Me) ?? null;
}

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
  manager: "Manager",
  member: "Team member",
};
