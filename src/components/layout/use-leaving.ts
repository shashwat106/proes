"use client";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { SHOW_LOADING } from "@/components/layout/show-loading";

// Where the person is going, from the moment they click a link until that page is on the screen; null otherwise.
// The loading bar and the page outlines both follow it.
// Links are noticed here; code that changes the page with the router calls showLoading() first.
const GIVE_UP_MS = 20_000;

export function useLeaving(): string | null {
  const params = useSearchParams().toString();
  const here = usePathname() + (params ? `?${params}` : "");
  // The address being left, and the path being opened. Loading lasts exactly as long as the first is still on the screen.
  const [leaving, setLeaving] = useState<{ from: string; to: string } | null>(null);
  // Forget it once the address has changed, or coming back later would show the sign again. Not while rendering:
  // React may drop a half-done page change (a second click), and then ignores the next setLeaving(null).
  useEffect(() => () => setLeaving(null), [here]);

  useEffect(() => {
    // The browser may write an address differently (%2C or a comma), so both sides are compared in one form.
    const plain = (u: URL) => `${u.pathname}?${u.searchParams}`;
    const goTo = (address: string) => {
      const to = new URL(address, window.location.href);
      setLeaving(plain(to) === plain(new URL(window.location.href)) ? null : { from: here, to: to.pathname });
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;   // opens elsewhere
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (!a?.href || a.target === "_blank" || a.hasAttribute("download") || a.origin !== window.location.origin) return;
      if (a.getAttribute("href")!.startsWith("#")) return;
      goTo(a.href);
    };
    const onShow = (e: Event) => goTo((e as CustomEvent<string>).detail);
    document.addEventListener("click", onClick);
    window.addEventListener(SHOW_LOADING, onShow);
    return () => { document.removeEventListener("click", onClick); window.removeEventListener(SHOW_LOADING, onShow); };
  }, [here]);

  useEffect(() => {
    if (leaving === null) return;
    const t = setTimeout(() => setLeaving(null), GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  return leaving?.from === here ? leaving.to : null;
}
