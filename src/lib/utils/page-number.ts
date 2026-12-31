// The page number the address asks for, before anyone knows how many pages there are: a whole number from 1, else 1.
export function pageAsked(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
}

// The page number from the address: a whole number from 1 to the last page, else 1.
export function pageFrom(raw: string | undefined, total: number, size: number): number {
  const n = Number(raw);
  const last = Math.max(1, Math.ceil(total / size));
  return Number.isInteger(n) && n >= 1 ? Math.min(n, last) : 1;
}
