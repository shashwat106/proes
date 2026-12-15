import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import ImportForm from "@/components/ImportForm";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireMe(["admin", "partner"]);
  const db = await supabaseServer();
  const { data } = await db.from("projects").select("code, name, team:teams(name)").eq("status", "active").is("close_requested_at", null).order("code");
  const projects = ((data ?? []) as unknown as { code: number; name: string; team: { name: string } }[])
    .map((p) => ({ code: p.code, name: p.name, team: p.team.name }));
  return (
    <div style={{ maxWidth: 760 }}>
      <Link href="/projects" className="back">← Projects</Link>
      <h1 style={{ margin: "8px 0 20px" }}>Import subprojects</h1>
      <ImportForm projects={projects} initial={(await searchParams).p} />
    </div>
  );
}
