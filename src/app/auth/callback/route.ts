import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Google sends people back here after sign-in.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const to = new URL("/", request.url);
  if (code) {
    const db = await supabaseServer();
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (error) {
      to.pathname = "/login";
      to.search = "?error=google";
    }
  } else {
    to.pathname = "/login";
    to.search = "?error=google";
  }
  return NextResponse.redirect(to);
}
