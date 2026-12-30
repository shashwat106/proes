"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { showLoading } from "@/components/layout/show-loading";

// A drop-down that filters a list through the address (for example ?cat=Start-up). The first option clears it.
// An option is its own text, or [value, text] when the address holds something else (a person's id).
export default function ParamSelect({ name, label, options, all }: { name: string; label: string; options: (string | [string, string])[]; all: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const value = params.get(name) ?? "";
  return (
    <select className="fsel" aria-label={label} value={value} onChange={(e) => {
      const next = new URLSearchParams(params.toString());
      if (e.target.value) next.set(name, e.target.value); else next.delete(name);
      next.delete("p");
      const s = next.toString();
      const to = s ? `${path}?${s}` : path;
      showLoading(to);
      router.replace(to, { scroll: false });
    }}>
      <option value="">{all}</option>
      {options.map((o) => (typeof o === "string" ? [o, o] : o)).map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
}
