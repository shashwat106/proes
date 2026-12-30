import { redirect } from "next/navigation";
import { requireMe } from "@/lib/authentication/session";
import { HOME } from "@/config/application";

export default async function Home() {
  const me = await requireMe();
  redirect(HOME[me.role]);
}
