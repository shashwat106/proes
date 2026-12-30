import "server-only";
import { headers } from "next/headers";
import type { supabaseServer } from "@/lib/database/server";

export type SignEvent = "sign_in" | "sign_out" | "idle_sign_out";

// Writes one line in the sign-in log for the session in `db`. The address goes with every request (supabaseServer).
// A failure is reported in the server's log but never keeps anyone out of the app, or in it.
export async function recordSignEvent(db: Awaited<ReturnType<typeof supabaseServer>>, event: SignEvent): Promise<void> {
  const { error } = await db.rpc("record_sign_event", { _event: event, _device: (await headers()).get("user-agent") });
  if (error) console.error(`Sign-in log: ${event} was not recorded: ${error.message}`);
}
