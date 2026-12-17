import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import CloseReview from "@/features/projects/components/CloseReview";
import { waitingToClose } from "@/features/projects/project.repository";

export default async function ToClose() {
  await requireMe(["admin", "partner"]);
  const list = await waitingToClose();
  return (
    <>
      <Link href="/projects" className="back">← Projects</Link>
      <div className="head mb"><h1>Waiting to close</h1></div>
      <CloseReview list={list} />
    </>
  );
}
