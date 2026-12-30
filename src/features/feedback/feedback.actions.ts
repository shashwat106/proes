"use server";
import { rpc } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";
import { requireMe } from "@/lib/authentication/session";
import { FEEDBACK_STATUS, type FeedbackStatus, type Report } from "./feedback.model";
import { readyReports } from "./feedback.repository";

export async function handleFeedback(id: number, r: { status: FeedbackStatus; reply: string; ready: boolean; devText: string; cleared: string[] }): Promise<Result> {
  if (!(r.status in FEEDBACK_STATUS)) return fail("Pick a status.");
  if (r.ready && !r.devText.trim()) return fail("Write the text for the fix file first.");
  return rpc("handle_feedback", { _id: id, _status: r.status, _reply: r.reply, _ready: r.ready, _dev_text: r.devText, _cleared: r.cleared });
}

export async function reportsForFixing(): Promise<Report[]> {
  const me = await requireMe();
  return me.developer ? readyReports() : [];
}
