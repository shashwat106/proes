import { requireMe, ROLE_LABEL } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signOut } from "../actions";
import Nav from "@/components/Nav";
import IdleLogout from "@/components/IdleLogout";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const db = await supabaseServer();
  const { data: settings } = await db.from("app_settings").select("idle_logout_minutes").single();

  const items: [string, string][] = [];
  if (me.role !== "admin") items.push(["/work", "My work"]);
  if (me.role !== "member") items.push(["/teams", me.role === "manager" ? "My teams" : "Teams"]);
  if (me.role === "partner" || me.role === "manager") items.push(["/approvals", "Approvals"]);
  if (me.role !== "member") items.push(["/log", "Activity log"]);
  if (me.role === "admin") items.push(["/admin", "People & teams"]);

  return (
    <div className="wrap wide">
      <div className="top">
        <div className="brand"><span className="mark">A</span>Acupro</div>
        <Nav items={items} />
        <span className="who">{me.full_name} · {ROLE_LABEL[me.role]}</span>
        <form action={signOut}><button className="lnk" type="submit">Sign out</button></form>
      </div>
      {children}
      <IdleLogout minutes={settings?.idle_logout_minutes ?? 30} />
    </div>
  );
}
