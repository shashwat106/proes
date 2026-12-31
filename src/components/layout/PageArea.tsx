"use client";
import { usePathname } from "next/navigation";
import PageSkeleton from "@/components/shared/Skeletons";
import { outlineFor } from "@/components/layout/page-outline";
import { useLeaving } from "@/components/layout/use-leaving";

// The page under the top bar. When someone opens another page, its outline takes this one's place at once, until the
// new page is ready. Changing a tab, filter or search on the same page keeps the page and shows only the loading bar.
// Not Next.js's loading.tsx: React keeps such a screen up for at least 0.3 seconds, so pages that are ready sooner,
// which is most of them, would arrive later than without one (decision 0042).
// The old page is hidden, not removed: if the new one never comes, it is back as it was.
export default function PageArea({ firm, children }: { firm: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const to = useLeaving();
  const outline = to !== null && to !== path ? outlineFor(to) : null;
  return (
    <>
      <div style={{ display: outline ? "none" : "contents" }}>{children}</div>
      {outline && <PageSkeleton outline={outline} firm={firm} />}
    </>
  );
}
