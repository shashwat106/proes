"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { showLoading } from "@/components/layout/show-loading";

// Search a list (projects by default: name, code or client). Filters as you type; the term stays in the address.
export default function ListSearch({ label = "Search projects" }: { label?: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const go = (v: string) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (v.trim()) next.set("q", v.trim()); else next.delete("q");
      const s = next.toString();
      const to = s ? `${path}?${s}` : path;
      showLoading(to);
      router.replace(to, { scroll: false });
    }, 250);
  };

  return (
    <label className="search">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
      <input type="search" aria-label={label} placeholder={label} autoComplete="off" value={q}
        onChange={(e) => { setQ(e.target.value); go(e.target.value); }}
        onKeyDown={(e) => { if (e.key === "Escape" && q) { setQ(""); go(""); } }} />
    </label>
  );
}
