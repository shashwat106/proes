"use client";
import { supabaseBrowser } from "@/lib/database/client";
import { PROOF_BUCKET } from "@/config/application";
import { MAX_FILE_MB } from "@/config/business-rules";
import { recordAttachment } from "./attachment.actions";

// A file's storage name carries a fingerprint of its content, so the same file sent again (a retry, a double click)
// lands on the same name: storage keeps one copy and the database records it once.
async function fingerprint(f: File): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()));
  return Array.from(hash.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Uploads proof files from the browser straight to storage (the storage rules check who may), then records each
// against its subproject. If the record is refused, the uploaded file is removed again, so nothing is left behind.
// Stops at the first problem and says which file. Returns an error message or null.
export async function uploadProof(subId: string, files: File[]): Promise<string | null> {
  const db = supabaseBrowser();
  for (const f of files) {
    if (f.size > MAX_FILE_MB * 1024 * 1024) return `${f.name} is over ${MAX_FILE_MB} MB.`;
    const path = `${subId}/${await fingerprint(f)}-${f.name.replace(/[^\w.\- ]/g, "_")}`;
    const up = await db.storage.from(PROOF_BUCKET).upload(path, f);
    // Already in storage: an earlier try uploaded it. Recording it again is safe (it is recorded at most once).
    const err = up.error as { statusCode?: string; code?: string } | null;
    const there = !!err && (err.statusCode === "409" || err.code === "ResourceAlreadyExists");
    if (err && !there) return `Could not upload ${f.name}.`;
    const r = await recordAttachment(subId, f.name, path);
    if (!r.ok) {
      await db.storage.from(PROOF_BUCKET).remove([path]); // only an unrecorded file of your own can be removed
      return r.error;
    }
  }
  return null;
}
