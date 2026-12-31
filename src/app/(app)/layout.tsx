import Image from "next/image";
import Link from "next/link";
import { requireMe, ROLE_LABEL } from "@/lib/authentication/session";
import { idleLogoutMinutes } from "@/lib/database/settings";
import { myTeamNames } from "@/features/teams/team.repository";
import { signOut } from "@/features/authentication/auth.actions";
import Nav from "@/components/layout/Nav";
import PageArea from "@/components/layout/PageArea";
import LoadingBar from "@/components/layout/LoadingBar";
import { HOME } from "@/config/application";
import { initials } from "@/lib/utils/labels";
import ReportButton from "@/features/feedback/components/ReportButton";
import { newReports } from "@/features/feedback/feedback.repository";
import IdleLogout from "@/features/authentication/components/IdleLogout";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const [minutes, teamName, reports] = await Promise.all([
    idleLogoutMinutes(),
    me.role !== "admin" ? myTeamNames(me.id) : Promise.resolve(""),
    me.developer ? newReports() : Promise.resolve(0),
  ]);

  const items: [string, string, number?][] = [];
  if (me.role === "admin") {
    // The admin's menu, as the user ordered it: Groups, Projects, Subprojects (the teams' work).
    // Projects waiting to close are reached from Projects → Waiting to close, not a tab of their own.
    items.push(["/groups", "Groups"], ["/projects", "Projects"], ["/teams", "Subprojects"]);
  } else if (me.role === "partner") {
    // Partners lead with the overview; My work holds what they do or review (they can be the doer since 2026-12-30).
    items.push(["/overview", "Overview"], ["/work", "My work"], ["/teams", "Teams"], ["/groups", "Groups"]);
  } else {
    items.push(["/work", "My work"], ["/teams", me.role === "senior" ? "My team" : "Team"]);
    // Seniors see the active groups, to look only (2026-12-30).
    if (me.role === "senior") items.push(["/groups", "Groups"]);
  }
  // Under the name: the level, and the teams for everyone but the admin ("Team member, Team A").

  if (me.role === "admin") items.push(["/admin", "People & teams"]);
  items.push(["/log", "Activity log"]);
  // Feedback comes last. The admin only reads it; the developers handle it, so only they get the number of new ones.
  if (me.role === "admin" || me.developer) items.push(["/feedback", "Feedback", reports]);

  return (
    <div className="wrap wide">
      <header className="pillnav">
        <Link href={HOME[me.role]} className="logo" aria-label="Acupro Consulting, home">
          <Image className="wm" src="/brand/acupro-consulting-logo.png" alt="" width={80} height={35} priority />
          <Image className="mk" src="/brand/acupro-mark.png" alt="" width={30} height={30} />
        </Link>
        <Nav items={items} />
        <ReportButton className="rep">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21V4h13l-3 4.5L18 13H5" /></svg>
        </ReportButton>
        <div className="me">
          <span className="av" aria-hidden="true">{initials(me.full_name)}</span>
          <span className="who"><b>{me.full_name}</b><span className="role">{ROLE_LABEL[me.role]}{teamName ? `, ${teamName}` : ""}</span></span>
          <form action={signOut}>
            <button className="out" type="submit" aria-label="Sign out" title="Sign out">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" /></svg>
            </button>
          </form>
        </div>
        <LoadingBar />
      </header>
      <PageArea firm={me.role === "admin" || me.role === "partner"}>{children}</PageArea>
      <IdleLogout minutes={minutes} />
    </div>
  );
}
