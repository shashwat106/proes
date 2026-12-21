import { SEND_BACK_MIN_CHARS } from "@/config/business-rules";

// Sending work back needs a real reason (review P1-14). Spaces at either end do not count. The database checks too.
export function checkSendBack(reason: string): string | null {
  const n = [...reason.trim()].length;
  if (n === 0) return `Write the reason for sending it back (at least ${SEND_BACK_MIN_CHARS} characters).`;
  if (n < SEND_BACK_MIN_CHARS) return `Write the reason for sending it back: at least ${SEND_BACK_MIN_CHARS} characters (${n} now).`;
  return null;
}
