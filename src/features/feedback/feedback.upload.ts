"use client";
import { supabaseBrowser } from "@/lib/database/client";
import { FEEDBACK_BUCKET } from "@/config/application";
import { FEEDBACK_LIMITS, FILE_LINK_SECONDS, FILES_AT_ONCE } from "@/config/business-rules";
import { atOnce } from "@/lib/utils/at-once";

const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const PICTURE_TYPES = Object.keys(TYPES).join(",");

// Why a picture can't be attached, or null.
export const pictureProblem = (f: File): string | null =>
  !(f.type in TYPES) ? "Only pictures can be attached (PNG, JPG or WebP)."
    : f.size > FEEDBACK_LIMITS.fileMb * 1024 * 1024 ? `That picture is over ${FEEDBACK_LIMITS.fileMb} MB.` : null;

const newName = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

// Uploads screenshots to the person's own private folder. All of them, or none are left behind.
export async function uploadShots(files: File[]): Promise<{ ok: true; paths: string[] } | { ok: false; error: string }> {
  const db = supabaseBrowser();
  const { data } = await db.auth.getSession();
  if (!data.session) return { ok: false, error: "You are signed out. Sign in again and retry." };
  const own = data.session.user.id;
  // All at the same time; the paths keep the order the screenshots were added in.
  const sent = await atOnce(files, FILES_AT_ONCE, async (f) => {
    const path = `${own}/${newName()}.${TYPES[f.type]}`;
    const { error } = await db.storage.from(FEEDBACK_BUCKET).upload(path, f, { contentType: f.type });
    return error ? null : path;
  });
  const paths = sent.filter((p) => p !== null);
  if (paths.length < files.length) { await removeShots(paths); return { ok: false, error: "A screenshot could not be uploaded. Try again." }; }
  return { ok: true, paths };
}

// Only uploads not yet part of a sent report can be removed (the database checks).
export async function removeShots(paths: string[]) {
  if (paths.length) await supabaseBrowser().storage.from(FEEDBACK_BUCKET).remove(paths);
}

// Short-lived links to private screenshots, by path.
export async function shotLinks(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await supabaseBrowser().storage.from(FEEDBACK_BUCKET).createSignedUrls(paths, FILE_LINK_SECONDS);
  if (error) throw new Error(error.message);
  return Object.fromEntries(data.flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])));
}
