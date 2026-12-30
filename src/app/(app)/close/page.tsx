import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import CloseReview from "@/features/projects/components/CloseReview";
import { waitingToClose } from "@/features/projects/project.repository";

// The admin only: nobody else closes a project or sends it back (2026-12-30).
export default async function ToClose() {
  await requireMe(["admin"]);
  const list = await waitingToClose();
  return (
    <>
      <Link href="/projects" className="back">← Projects</Link>
      <div className="head mb"><h1>Waiting to close</h1></div>
      <CloseReview list={list} />
    </>
  );
}
