"use client";
import { outlineFor } from "@/components/layout/page-outline";
import { useLeaving } from "@/components/layout/use-leaving";
import { usePathname } from "next/navigation";

// The loading sign: a moving line under the top bar from the moment someone clicks a link, and the word "Loading"
// when the page takes longer than a blink. It goes away by itself when the new page is on the screen.
// Where the new page's outline shows (PageArea), that says it already, so the word is for screen readers only.
export default function LoadingBar() {
  const path = usePathname();
  const to = useLeaving();
  const outlined = to !== null && to !== path && outlineFor(to) !== null;
  return (
    <div role="status">
      {to !== null && <><span className="ldbar" aria-hidden="true" /><span className={outlined ? "sr" : "ldtag"}>Loading…</span></>}
    </div>
  );
}
