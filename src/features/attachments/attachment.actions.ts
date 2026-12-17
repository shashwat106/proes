"use server";
import { rpc } from "@/lib/database/rpc";

// Records a proof file already uploaded to storage against its subproject.
export async function recordAttachment(sub: string, name: string, path: string) {
  return rpc("record_attachment", { _sub: sub, _name: name, _path: path });
}
