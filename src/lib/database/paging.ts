// The database hands back at most 1000 rows per request (Supabase's API limit). Lists that can grow past
// that (projects, subprojects, open work) are read page by page through this, so nothing is silently cut.
// page(from, to) must build a fresh query with .range(from, to) and a stable order (end with .order("id")).
// A failed read throws, rather than showing an empty or partial list as if it were complete.
export const PAGE_SIZE = 1000;
type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;
export async function allRows<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) return out;
  }
}

// Splits a long id list so a request address stays short (used with .in("id", batch)).
export const inBatches = <T>(items: T[], size = 100): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};
