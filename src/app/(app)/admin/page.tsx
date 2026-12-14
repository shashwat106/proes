import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import PeopleAdmin from "@/components/PeopleAdmin";

export default async function Admin() {
  const me = await requireMe(["admin"]);
  const db = await supabaseServer();
  const [{ data: people }, { data: teams }, { data: members }] = await Promise.all([
    db.from("profiles").select("id, email, full_name, role, active").order("full_name"),
    db.from("teams").select("id, name, manager_id").order("name"),
    db.from("team_members").select("team_id, user_id"),
  ]);
  return (
    <>
      <div className="head"><div><div className="lab">Admin</div><h1>People &amp; teams</h1></div></div>
      <div className="meta">Give each person a level, switch off people who leave, and set up teams. Every change goes to the activity log.</div>
      <PeopleAdmin me={me.id} people={people ?? []} teams={teams ?? []} members={members ?? []} />
    </>
  );
}
