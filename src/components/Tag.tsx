import { TAG, type Status } from "@/lib/labels";

export default function Tag({ status }: { status: Status }) {
  const [label, tone] = TAG[status];
  return <span className={`tag ${tone}`}>{label}</span>;
}
