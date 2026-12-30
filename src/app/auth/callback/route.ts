import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/database/server";
import { siteUrl } from "@/lib/authentication/site-url";
import { recordSignEvent } from "@/features/sign-ins/sign-in.service";

// Google sends people back here after sign-in.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  // Behind a hosting provider request.url can be the internal address, so use the public one.
  const to = new URL("/", await siteUrl());
  if (code) {
    const db = await supabaseServer();
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (error) {
      to.pathname = "/login";
      to.search = "?error=google";
    } else {
      await recordSignEvent(db, "sign_in");
    }
  } else {
    to.pathname = "/login";
    to.search = "?error=google";
  }
  return NextResponse.redirect(to);
}
