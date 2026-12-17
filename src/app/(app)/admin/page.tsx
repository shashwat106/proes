import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { peopleAndTeams } from "@/features/employees/employee.repository";
import PeopleAdmin from "@/features/employees/components/PeopleAdmin";
import TeamsAdmin from "@/features/teams/components/TeamsAdmin";
import { hasLeft } from "@/features/employees/employee.model";

// People & teams, for the admin: two tabs. People lists everyone (Active and Left); Teams shows the team cards.
export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireMe(["admin"]);
  const tab = (await searchParams).tab === "teams" ? "teams" : "people";
  const { people: all, teams, members, openWork } = await peopleAndTeams();

  return (
    <>
      <h1 className="sr">People &amp; teams</h1>
      <div className="wbar">
        <nav className="wtabs" aria-label="People and teams">
          <Link href="/admin" className={tab === "people" ? "on" : ""} aria-current={tab === "people" ? "page" : undefined}>
            People <span className="bd">{all.filter((p) => !hasLeft(p)).length}</span>
          </Link>
          <Link href="/admin?tab=teams" className={tab === "teams" ? "on" : ""} aria-current={tab === "teams" ? "page" : undefined}>
            Teams <span className="bd">{teams.length}</span>
          </Link>
        </nav>
      </div>
      {tab === "people"
        ? <PeopleAdmin me={me.id} people={all} teams={teams} members={members} openWork={openWork} />
        : <TeamsAdmin people={all} teams={teams} members={members} />}
    </>
  );
}
