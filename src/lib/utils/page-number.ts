// The page number from the address: a whole number from 1 to the last page, else 1.
export function pageFrom(raw: string | undefined, total: number, size: number): number {
  const n = Number(raw);
  const last = Math.max(1, Math.ceil(total / size));
  return Number.isInteger(n) && n >= 1 ? Math.min(n, last) : 1;
}
