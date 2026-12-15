import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import ImportForm from "@/components/ImportForm";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireMe(["admin", "partner"]);
  const db = await supabaseServer();
  const p = (await searchParams).p;
  const { data } = await db.from("projects").select("id, code, name, team:teams(name)").eq("status", "active").is("close_requested_at", null).order("code");
  const rows = (data ?? []) as unknown as { id: string; code: number; name: string; team: { name: string } }[];
  const from = p ? rows.find((r) => String(r.code) === p) : undefined;
  const projects = rows
    .map((p) => ({ code: p.code, name: p.name, team: p.team.name }));
  return (
    <div className="narrow">
      <Link href={from ? `/projects/${from.id}` : "/projects"} className="back">← {from ? from.name : "Projects"}</Link>
      <div className="head mb"><h1>Import subprojects</h1></div>
      <ImportForm projects={projects} initial={p} doneHref={from ? `/projects/${from.id}` : "/projects"} />
    </div>
  );
}
