// Reads a query's rows, or raises its error. A failed read must never look like an empty list:
// the page's error screen (app/(app)/error.tsx) shows instead, with a Try again button.
type Query = PromiseLike<{ data: unknown; error: { message: string } | null }>;
export async function must<T>(q: Query): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data as T;
}
