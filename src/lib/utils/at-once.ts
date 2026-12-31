// Runs a job for every item, at most `limit` at the same time, and gives the results in the items' order.
// A job that throws stops new ones from starting, and the error comes out once those already running have ended.
export async function atOnce<T, R>(items: T[], limit: number, job: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  let failed: { error: unknown } | null = null;
  const worker = async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try { out[i] = await job(items[i], i); } catch (error) { failed ??= { error }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failed) throw (failed as { error: unknown }).error;
  return out;
}
