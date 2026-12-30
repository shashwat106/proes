import { isIP } from "node:net";

// The person's own address, from the headers the hosting provider sets.
// Live (DigitalOcean App Platform): do-connecting-ip, which its edge writes itself. x-forwarded-for is not used
// there: it holds DigitalOcean's own server, and a visitor can put anything in it.
// This computer: x-forwarded-for is all Next.js gives, so it is used only when the app is not live.
export function clientIp(get: (name: string) => string | null | undefined, live: boolean): string | null {
  const raw = get("do-connecting-ip") ?? (live ? null : get("x-forwarded-for")?.split(",")[0]);
  const ip = raw?.trim().replace(/^::ffff:(?=\d+\.)/i, "") ?? "";
  return isIP(ip) ? ip : null;
}
