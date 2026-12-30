import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { must } from "@/lib/database/read";
import { pageFrom } from "@/lib/utils/page-number";
import { LIST_PAGE_SIZE } from "@/config/business-rules";
import type { SignEvent } from "./sign-in.service";

export type SignRow = {
  id: number; at: string; event: SignEvent; ip: string | null; gateway_ip: string | null; device: string | null;
  person: { full_name: string; email: string } | null;
};

// One page of sign-ins and sign-outs, newest first, optionally for one person. Admin only: the database gives
// everyone else no rows.
export async function signEvents(person: string, askedPage: string | undefined) {
  const db = await supabaseServer();
  let count = db.from("sign_events").select("id", { count: "exact", head: true });
  if (person) count = count.eq("user_id", person);
  const { count: total, error } = await count;
  if (error) throw new Error(error.message);
  const page = pageFrom(askedPage, total ?? 0, LIST_PAGE_SIZE);
  const from = (page - 1) * LIST_PAGE_SIZE;
  let q = db.from("sign_events")
    .select("id, at, event, ip, gateway_ip, device, person:profiles!sign_events_user_id_fkey(full_name, email)")
    .order("at", { ascending: false }).order("id", { ascending: false }).range(from, from + LIST_PAGE_SIZE - 1);
  if (person) q = q.eq("user_id", person);
  return { rows: await must<SignRow[]>(q), total: total ?? 0, page };
}
