"use client";
import { supabaseBrowser } from "@/lib/database/client";
import { PROOF_BUCKET } from "@/config/application";
import { MAX_FILE_MB } from "@/config/business-rules";
import { recordAttachment } from "./attachment.actions";

// Uploads proof files from the browser straight to storage (the storage rules check who may), then records each
// against its subproject. Stops at the first problem and says which file. Returns an error message or null.
export async function uploadProof(subId: string, files: File[]): Promise<string | null> {
  const db = supabaseBrowser();
  for (const f of files) {
    if (f.size > MAX_FILE_MB * 1024 * 1024) return `${f.name} is over ${MAX_FILE_MB} MB.`;
    const path = `${subId}/${Date.now()}-${f.name.replace(/[^\w.\- ]/g, "_")}`;
    const up = await db.storage.from(PROOF_BUCKET).upload(path, f);
    if (up.error) return `Could not upload ${f.name}.`;
    const r = await recordAttachment(subId, f.name, path);
    if (!r.ok) return r.error;
  }
  return null;
}
