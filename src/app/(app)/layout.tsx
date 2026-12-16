import Link from "next/link";
import { requireMe, ROLE_LABEL } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signOut } from "../actions";
import Nav from "@/components/Nav";
import IdleLogout from "@/components/IdleLogout";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const db = await supabaseServer();
  const { data: settings } = await db.from("app_settings").select("idle_logout_minutes").single();

  const items: [string, string, number?][] = [];
  if (me.role === "admin") {
    // The admin's menu, as the user ordered it: Groups, Projects, Subprojects (the teams' work).
    // Projects waiting to close are reached from Projects → Waiting to close, not a tab of their own.
    items.push(["/groups", "Groups"], ["/projects", "Projects"], ["/teams", "Subprojects"]);
  } else if (me.role === "partner") {
    // Partners lead with the firm-wide overview; they do no day-to-day work list.
    items.push(["/overview", "Overview"], ["/teams", "Teams"]);
  } else {
    items.push(["/work", "My work"], ["/teams", me.role === "manager" ? "My team" : "Team"]);
  }
  // Under the name: the level, and the team for managers and members ("Team member, Team A").
  let teamName = "";
  if (me.role === "manager" || me.role === "member") {
    const [{ data: led }, { data: mem }] = await Promise.all([
      db.from("teams").select("name").eq("manager_id", me.id).order("name"),
      db.from("team_members").select("team:teams(name)").eq("user_id", me.id),
    ]);
    const names = [...(led ?? []).map((t) => t.name), ...((mem ?? []) as unknown as { team: { name: string } | null }[]).map((m) => m.team?.name ?? "")];
    teamName = [...new Set(names.filter(Boolean))].sort().join(", ");
  }
  // Activity log always comes last.
  if (me.role === "admin") items.push(["/admin", "People & teams"]);
  items.push(["/log", "Activity log"]);

  return (
    <div className="wrap wide">
      <header className="pillnav">
        <Link href="/" className="logo" aria-label="Acupro, home"><span className="mk" aria-hidden="true">A</span><span className="wm">Acupro</span></Link>
        <Nav items={items} />
        <div className="me">
          <span className="av" aria-hidden="true">{me.full_name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
          <span className="who"><b>{me.full_name}</b><span className="role">{ROLE_LABEL[me.role]}{teamName ? `, ${teamName}` : ""}</span></span>
          <form action={signOut}>
            <button className="out" type="submit" aria-label="Sign out" title="Sign out">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" /></svg>
            </button>
          </form>
        </div>
      </header>
      {children}
      <IdleLogout minutes={settings?.idle_logout_minutes ?? 30} />
    </div>
  );
}
