"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import GroupDialog from "@/features/client-groups/components/GroupDialog";

export default function NewGroupButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>+ New group</button>
      {open && <GroupDialog onClose={() => setOpen(false)} onCreated={() => { setOpen(false); router.refresh(); }} />}
    </>
  );
}
