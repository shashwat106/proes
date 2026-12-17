// What every server action returns: ok, or a message the screen can show as it is.
export type Result = { ok: true } | { ok: false; error: string };

export const ok = (): Result => ({ ok: true });
export const fail = (e: { message?: string } | string | null): { ok: false; error: string } =>
  ({ ok: false, error: typeof e === "string" ? e : e?.message ?? "Something went wrong." });
