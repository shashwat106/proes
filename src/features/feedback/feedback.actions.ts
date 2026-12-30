"use server";
import { headers } from "next/headers";
import { rpc, rpcWith } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";
import { supabaseServer } from "@/lib/database/server";
import { requireMe } from "@/lib/authentication/session";
import { projectNo } from "@/lib/utils/labels";
import { FEEDBACK_STATUS, projectIdIn, type FeedbackStatus, type Impact, type Kind, type Report } from "./feedback.model";
import { readyReports } from "./feedback.repository";

// The person, the time and the browser are taken here, never asked for. Screenshots are uploaded before this
// (feedback.upload.ts); the report and its files are saved together.
export async function sendFeedback(r: { kind: Kind; body: string; impact: Impact; page: string; screen: string; errorRef: string | null; paths: string[] }) {
  if (!r.body.trim()) return fail("Write what happened first.");
  const id = projectIdIn(r.page);
  let project: string | null = null;
  if (id) {
    const db = await supabaseServer();
    const { data } = await db.from("projects").select("code, code_suffix").eq("id", id).maybeSingle();
    if (data) project = String(projectNo(data));
  }
  return rpcWith<number>("send_feedback", {
    _kind: r.kind, _body: r.body, _impact: r.impact, _page: r.page, _project: project,
    _device: (await headers()).get("user-agent"), _screen: r.screen, _error_ref: r.errorRef, _paths: r.paths,
  });
}

export async function handleFeedback(id: number, r: { status: FeedbackStatus; reply: string; ready: boolean; devText: string; cleared: string[] }): Promise<Result> {
  if (!(r.status in FEEDBACK_STATUS)) return fail("Pick a status.");
  if (r.ready && !r.devText.trim()) return fail("Write the text for the fix file first.");
  return rpc("handle_feedback", { _id: id, _status: r.status, _reply: r.reply, _ready: r.ready, _dev_text: r.devText, _cleared: r.cleared });
}

export async function reportsForFixing(): Promise<Report[]> {
  const me = await requireMe();
  return me.developer ? readyReports() : [];
}
