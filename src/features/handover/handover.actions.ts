"use server";
import { supabaseServer } from "@/lib/database/server";
import { allRows } from "@/lib/database/paging";
import { rpc } from "@/lib/database/rpc";
import { isUuid } from "@/lib/validation/ids";
import type { HandoverItem } from "./handover.types";

// The open subprojects a leaver is doer or reviewer of, for the handover. Read with the admin's own access.
export async function handoverItems(user: string): Promise<HandoverItem[]> {
  if (!isUuid(user)) return [];
  const db = await supabaseServer();
  type Row = { id: string; code: string; name: string; due: string; doer_id: string; reviewer_id: string; project: HandoverItem["project"] };
  const data = await allRows<Row>((a, b) => db.from("subprojects")
    .select("id, code, name, due, doer_id, reviewer_id, project:projects(id, code, name, team_id)")
    .neq("status", "closed").or(`doer_id.eq.${user},reviewer_id.eq.${user}`).order("due").order("id").range(a, b));
  return data.map((s) => ({
    id: s.id, code: s.code, name: s.name, due: s.due, project: s.project,
    role: s.doer_id === user ? "doer" : "reviewer", other: s.doer_id === user ? s.reviewer_id : s.doer_id,
  }));
}

// Hand over every open subproject and managed team, then move the person to Left. All or nothing.
export async function handOverAndLeave(user: string, lastDay: string, items: { sub: string; to: string }[], teams: { team: string; manager: string }[]) {
  return rpc("hand_over_and_leave", { _user: user, _last_day: lastDay, _items: items, _teams: teams });
}
