"use client";
import { useEffect } from "react";
import { supabaseBrowser } from "@/lib/database/client";
import { signOutIdle } from "@/features/authentication/auth.actions";

// Signs the user out after a period with no mouse, keyboard or touch activity.
export default function IdleLogout({ minutes }: { minutes: number }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const out = async () => {
      // Through the server, so it is recorded. If the server cannot be reached, sign out here all the same.
      try { await signOutIdle(); } catch { await supabaseBrowser().auth.signOut(); }
      window.location.href = "/login";
    };
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(out, minutes * 60_000);
    };
    const events = ["mousemove", "keydown", "pointerdown", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [minutes]);
  return null;
}
