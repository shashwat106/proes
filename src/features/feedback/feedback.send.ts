"use client";
import { supabaseBrowser } from "@/lib/database/client";
import { fail } from "@/lib/errors/result";
import { projectNo } from "@/lib/utils/labels";
import { projectIdIn, type Impact, type Kind } from "./feedback.model";

// Sent straight from the browser to the database, not through a server action like every other change. A page that was
// open when the app was updated can no longer reach its server actions, and that is when people most need to report a
// problem. The database function checks the person itself. Screenshots are uploaded before this (feedback.upload.ts);
// the report and its files are saved together.
export async function sendFeedback(r: { kind: Kind; body: string; impact: Impact; page: string; screen: string; errorRef: string | null; paths: string[] }) {
  const db = supabaseBrowser();
  const id = projectIdIn(r.page);
  let project: string | null = null;
  if (id) {
    const { data } = await db.from("projects").select("code, code_suffix").eq("id", id).maybeSingle();
    if (data) project = projectNo(data);
  }
  const { data, error } = await db.rpc("send_feedback", {
    _kind: r.kind, _body: r.body, _impact: r.impact, _page: r.page, _project: project,
    _device: navigator.userAgent, _screen: r.screen, _error_ref: r.errorRef, _paths: r.paths,
  });
  return error ? fail(error) : { ok: true as const, data: data as number };
}
