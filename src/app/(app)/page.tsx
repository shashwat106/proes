import { redirect } from "next/navigation";
import { requireMe } from "@/lib/authentication/session";

export default async function Home() {
  const me = await requireMe();
  // The admin lands on Subprojects (the teams' work), as the user chose.
  redirect(me.role === "admin" ? "/teams" : me.role === "partner" ? "/overview" : "/work");
}
