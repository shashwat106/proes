"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Nav({ items }: { items: [string, string, number?][] }) {
  // The close page has no tab of its own; it belongs under Projects.
  const raw = usePathname();
  const path = raw.startsWith("/close") ? "/projects" : raw;
  return (
    <nav aria-label="Main">
      {items.map(([href, label, badge]) => (
        <Link key={href} href={href} className={`navl ${path.startsWith(href) ? "on" : ""}`} aria-current={path.startsWith(href) ? "page" : undefined}>
          {label}
          {!!badge && <span className="nbadge" aria-label={`, ${badge} waiting`}>{badge}</span>}
        </Link>
      ))}
    </nav>
  );
}
