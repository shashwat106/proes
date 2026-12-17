import Link from "next/link";

// Previous / Next under a long list: "101–200 of 4,114". Nothing shows when everything fits on one page.
// href(n) builds the address of page n (1-based), keeping the page's other filters.
export default function Pager({ page, size, total, href }: { page: number; size: number; total: number; href: (n: number) => string }) {
  const pages = Math.ceil(total / size);
  if (pages <= 1) return null;
  const from = (page - 1) * size + 1, to = Math.min(page * size, total);
  const n = (x: number) => x.toLocaleString("en-IN");
  return (
    <nav className="pager" aria-label="Pages">
      <span className="sm">{n(from)}–{n(to)} of {n(total)}</span>
      <span className="bar">
        {page > 1 ? <Link className="btn o s" href={href(page - 1)} rel="prev">Previous</Link> : <span className="btn o s" aria-disabled="true">Previous</span>}
        {page < pages ? <Link className="btn o s" href={href(page + 1)} rel="next">Next</Link> : <span className="btn o s" aria-disabled="true">Next</span>}
      </span>
    </nav>
  );
}

