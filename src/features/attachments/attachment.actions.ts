"use server";
import { rpc } from "@/lib/database/rpc";
import type { Result } from "@/lib/errors/result";

// Records proof files already uploaded to storage against their subproject, in the order they were picked. The
// database checks each one by itself, so a refused file does not stop the others. One result per file.
export async function recordAttachments(sub: string, files: { name: string; path: string }[]): Promise<Result[]> {
  const out: Result[] = [];
  for (const f of files) out.push(await rpc("record_attachment", { _sub: sub, _name: f.name, _path: f.path }));
  return out;
}
