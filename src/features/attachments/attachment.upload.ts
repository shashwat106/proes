"use client";
import { supabaseBrowser } from "@/lib/database/client";
import { PROOF_BUCKET } from "@/config/application";
import { FILES_AT_ONCE, MAX_FILE_MB } from "@/config/business-rules";
import { atOnce } from "@/lib/utils/at-once";
import { recordAttachments } from "./attachment.actions";

// A file's storage name carries a fingerprint of its content, so the same file sent again (a retry, a double click)
// lands on the same name: storage keeps one copy and the database records it once.
async function fingerprint(f: File): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()));
  return Array.from(hash.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Uploads proof files from the browser straight to storage (the storage rules check who may), several at the same time,
// then records them against their subproject. If a record is refused, that uploaded file is removed again, so nothing
// is left behind. One bad file does not stop the others: saved says how many are attached, error names those that are not.
export async function uploadProof(subId: string, files: File[]): Promise<{ saved: number; error: string | null }> {
  const big = files.find((f) => f.size > MAX_FILE_MB * 1024 * 1024);
  if (big) return { saved: 0, error: `${big.name} is over ${MAX_FILE_MB} MB.` };
  const db = supabaseBrowser();
  const sent = await atOnce(files, FILES_AT_ONCE, async (f) => {
    try {
      const path = `${subId}/${await fingerprint(f)}-${f.name.replace(/[^\w.\- ]/g, "_")}`;
      const up = await db.storage.from(PROOF_BUCKET).upload(path, f);
      // Already in storage: an earlier try uploaded it. Recording it again is safe (it is recorded at most once).
      const err = up.error as { statusCode?: string; code?: string } | null;
      const there = !!err && (err.statusCode === "409" || err.code === "ResourceAlreadyExists");
      return { name: f.name, path, ok: !err || there };
    } catch { // the file could not be read (moved or deleted since it was picked)
      return { name: f.name, path: "", ok: false };
    }
  });
  const uploaded = sent.filter((f) => f.ok);
  const results = uploaded.length ? await recordAttachments(subId, uploaded.map(({ name, path }) => ({ name, path }))) : [];
  const refused = uploaded.filter((_, i) => !results[i]?.ok);
  if (refused.length) await db.storage.from(PROOF_BUCKET).remove(refused.map((f) => f.path)); // only unrecorded files of your own can be removed
  const failed = sent.filter((f) => !f.ok).map((f) => f.name);
  const why = results.find((r) => !r.ok);
  const error = failed.length ? `Could not upload ${failed.join(", ")}.` : why && !why.ok ? why.error : null;
  return { saved: uploaded.length - refused.length, error };
}
