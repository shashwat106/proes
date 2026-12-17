import { TAG } from "@/config/statuses";
import { type Status } from "@/types";

export default function StatusTag({ status }: { status: Status }) {
  const [label, tone] = TAG[status];
  return <span className={`tag ${tone}`}>{label}</span>;
}
