"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Nav({ items }: { items: [string, string][] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main">
      {items.map(([href, label]) => (
        <Link key={href} href={href} className={`navl ${path.startsWith(href) ? "on" : ""}`} aria-current={path.startsWith(href) ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
