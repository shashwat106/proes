import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import PeopleAdmin from "@/components/PeopleAdmin";

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireMe(["admin"]);
  const db = await supabaseServer();
  const [{ data: people }, { data: teams }, { data: members }] = await Promise.all([
    db.from("profiles").select("id, email, full_name, role, active").order("full_name"),
    db.from("teams").select("id, name, manager_id").order("name"),
    db.from("team_members").select("team_id, user_id"),
  ]);
  const tab = (await searchParams).tab === "teams" ? "teams" : "people";
  return <PeopleAdmin me={me.id} people={people ?? []} teams={teams ?? []} members={members ?? []} initialTab={tab} />;
}
