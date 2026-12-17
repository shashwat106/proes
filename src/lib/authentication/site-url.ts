import { headers } from "next/headers";
import { siteUrlSetting } from "@/config/environment";

// The address people use to reach the app, for links that leave and come back (Google sign-in).
// Live: set SITE_URL, e.g. https://app.example.com, so the app never trusts a header for it.
// Locally it is worked out from the request, so 127.0.0.1 and Wi-Fi addresses both work.
export async function siteUrl(): Promise<string> {
  const fixed = siteUrlSetting();
  if (fixed) return fixed;
  const h = await headers();
  const origin = h.get("origin");
  if (origin && origin !== "null") return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "127.0.0.1:3000";
  const proto = h.get("x-forwarded-proto") ?? (/^(127\.|localhost|10\.|192\.168\.|172\.)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}
