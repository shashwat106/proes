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

// The same, for long lists read on every visit (Projects): the first request also asks how many rows there are,
// then every other page is read at the same time instead of one after another. page(from, to, count) must ask for
// { count: "exact" } in .select() when count is true.
type CountedPage = PromiseLike<{ data: unknown[] | null; error: { message: string } | null; count?: number | null }>;
export async function allRowsAtOnce<T>(page: (from: number, to: number, count: boolean) => CountedPage): Promise<T[]> {
  const first = await page(0, PAGE_SIZE - 1, true);
  if (first.error) throw new Error(first.error.message);
  const rows = (first.data ?? []) as T[];
  const total = first.count ?? rows.length;
  if (rows.length < PAGE_SIZE || total <= PAGE_SIZE) return rows;
  const rest = await Promise.all(Array.from({ length: Math.ceil(total / PAGE_SIZE) - 1 }, (_, i) =>
    page((i + 1) * PAGE_SIZE, (i + 2) * PAGE_SIZE - 1, false)));
  for (const r of rest) if (r.error) throw new Error(r.error.message);
  const all = rows.concat(...rest.map((r) => (r.data ?? []) as T[]));
  // Rows added while reading (past the count) are read the slow, certain way rather than dropped.
  const last = rest.at(-1);
  if ((last?.data?.length ?? 0) === PAGE_SIZE) {
    for (let from = Math.ceil(total / PAGE_SIZE) * PAGE_SIZE; ; from += PAGE_SIZE) {
      const more = await page(from, from + PAGE_SIZE - 1, false);
      if (more.error) throw new Error(more.error.message);
      all.push(...((more.data ?? []) as T[]));
      if ((more.data?.length ?? 0) < PAGE_SIZE) break;
    }
  }
  return all;
}

// Splits a long id list so a request address stays short (used with .in("id", batch)).
export const inBatches = <T>(items: T[], size = 100): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};
