import "server-only";
import { supabaseServer } from "./server";
import { DEFAULT_IDLE_LOGOUT_MINUTES } from "@/config/business-rules";

// Firm-wide settings the admin can change (one row in app_settings).
export async function idleLogoutMinutes(): Promise<number> {
  const db = await supabaseServer();
  const { data } = await db.from("app_settings").select("idle_logout_minutes").maybeSingle();
  return data?.idle_logout_minutes ?? DEFAULT_IDLE_LOGOUT_MINUTES;
}
