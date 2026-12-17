import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { allRows } from "@/lib/data";
import PeopleAdmin from "@/components/PeopleAdmin";
import TeamsAdmin from "@/components/TeamsAdmin";
import { type P, hasLeft } from "@/components/people";

// People & teams, for the admin: two tabs. People lists everyone (Active and Left); Teams shows the team cards.
export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireMe(["admin"]);
  const tab = (await searchParams).tab === "teams" ? "teams" : "people";
  const db = await supabaseServer();
  const [{ data: people }, { data: teams }, { data: members }, { data: open }] = await Promise.all([
    db.from("profiles").select("id, email, full_name, role, active, left_at, last_day").order("full_name"),
    db.from("teams").select("id, name, manager_id").order("name"),
    db.from("team_members").select("team_id, user_id"),
    allRows<{ doer_id: string | null; reviewer_id: string | null }>((a, b) => db.from("subprojects").select("doer_id, reviewer_id").neq("status", "closed").order("id").range(a, b)).then((data) => ({ data })),
  ]);
  const all = people ?? [];
  // Open subprojects per person, to warn before someone is moved to Left.
  const openWork: Record<string, number> = {};
  for (const s of open ?? []) for (const id of new Set([s.doer_id, s.reviewer_id])) if (id) openWork[id] = (openWork[id] ?? 0) + 1;

  return (
    <>
      <h1 className="sr">People &amp; teams</h1>
      <div className="wbar">
        <nav className="wtabs" aria-label="People and teams">
          <Link href="/admin" className={tab === "people" ? "on" : ""} aria-current={tab === "people" ? "page" : undefined}>
            People <span className="bd">{all.filter((p) => !hasLeft(p as P)).length}</span>
          </Link>
          <Link href="/admin?tab=teams" className={tab === "teams" ? "on" : ""} aria-current={tab === "teams" ? "page" : undefined}>
            Teams <span className="bd">{(teams ?? []).length}</span>
          </Link>
        </nav>
      </div>
      {tab === "people"
        ? <PeopleAdmin me={me.id} people={all} teams={teams ?? []} members={members ?? []} openWork={openWork} />
        : <TeamsAdmin people={all} teams={teams ?? []} members={members ?? []} />}
    </>
  );
}
