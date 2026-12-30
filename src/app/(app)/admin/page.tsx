import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { peopleAndTeams } from "@/features/employees/employee.repository";
import PeopleAdmin from "@/features/employees/components/PeopleAdmin";
import TeamsAdmin from "@/features/teams/components/TeamsAdmin";
import { hasLeft } from "@/features/employees/employee.model";
import { signEvents } from "@/features/sign-ins/sign-in.repository";
import SignIns from "@/features/sign-ins/components/SignIns";
import { isUuid } from "@/lib/validation/ids";

// People & teams, for the admin: three tabs. People lists everyone (Active and Left); Teams shows the team cards;
// Sign-ins shows who signed in and out, when and from which address.
export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string; person?: string; p?: string }> }) {
  const me = await requireMe(["admin"]);
  const sp = await searchParams;
  const tab = sp.tab === "teams" || sp.tab === "signins" ? sp.tab : "people";
  const person = isUuid(sp.person ?? "") ? sp.person! : "";
  const [{ people: all, teams, members, openWork }, signs] = await Promise.all([
    peopleAndTeams(),
    tab === "signins" ? signEvents(person, sp.p) : null,
  ]);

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
          <Link href="/admin?tab=signins" className={tab === "signins" ? "on" : ""} aria-current={tab === "signins" ? "page" : undefined}>Sign-ins</Link>
        </nav>
      </div>
      {signs ? <SignIns {...signs} person={person} people={all} />
        : tab === "teams" ? <TeamsAdmin people={all} teams={teams} members={members} />
        : <PeopleAdmin me={me.id} people={all} teams={teams} members={members} openWork={openWork} />}
    </>
  );
}
