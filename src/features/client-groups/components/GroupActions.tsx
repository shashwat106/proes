"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import GroupDialog from "@/features/client-groups/components/GroupDialog";
import { setGroupActive } from "@/features/client-groups/group.actions";

// Edit group, and Deactivate / Reactivate, on a group's page (admin and partners).
export default function GroupActions({ group, activeProjects }: {
  group: { id: string; code: string; name: string; category: string; active: boolean }; activeProjects: number;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const toggle = () =>
    start(async () => {
      setErr("");
      if (group.active && activeProjects > 0) {
        return setErr(`This group has ${activeProjects} active project${activeProjects === 1 ? "" : "s"}. Close ${activeProjects === 1 ? "it" : "them"} first.`);
      }
      if (group.active && !confirm(`Deactivate ${group.name}? It will not be offered for new projects until it is reactivated.`)) return;
      const r = await setGroupActive(group.id, !group.active);
      if (!r.ok) return setErr(r.error);
      router.refresh();
    });
  return (
    <>
      <button className="btn o" onClick={() => setEditing(true)}>Edit group</button>
      <button className="btn o" disabled={busy} onClick={toggle}>{group.active ? "Deactivate" : "Reactivate"}</button>
      {err && <span className="err" role="alert" style={{ flexBasis: "100%", textAlign: "right", order: 9 }}>{err}</span>}
      {editing && <GroupDialog group={group} onClose={() => setEditing(false)} onCreated={() => { setEditing(false); router.refresh(); }} />}
    </>
  );
}
