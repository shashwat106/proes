"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import GroupDialog from "@/features/client-groups/components/GroupDialog";

// Edit, on each row of the Groups list: the same pop-up as Edit group on the group's own page.
export default function EditGroupButton({ group }: { group: { id: string; code: string; name: string; category: string } }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const done = () => { setEditing(false); router.refresh(); };
  return (
    <>
      <button className="lnk" aria-label={`Edit ${group.name}`} onClick={() => setEditing(true)}>Edit</button>
      {editing && <GroupDialog group={group} onClose={() => setEditing(false)} onCreated={done} />}
    </>
  );
}
