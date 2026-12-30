import type { Progress } from "@/lib/utils/labels";
import type { Currency } from "@/types";

export type NewProjectInput = {
  name: string; group: string; team: string; close: string; renewal: string;
  feeStatus: string; fee: string; currency: Currency;
};

// What Edit project can change. Moving to another team gives open work people from the new team where needed.
export type EditProjectInput = {
  name: string; group: string; team: string; close: string; renewal: string; feeStatus: string; fee: string; currency: Currency;
};

// A row of the Projects list and a group's page.
export type ProjectRow = {
  id: string; code: number; code_suffix: string; name: string; status: string; close_date: string | null; renewal_date?: string | null;
  fee: number | null; fee_currency: Currency; close_requested_at: string | null; closed_at?: string | null; client?: { name: string }; team: { name: string };
  progress: Progress;
};

// A project as its own page shows it.
export type ProjectDetail = {
  id: string; code: number; code_suffix: string; name: string; status: string; team_id: string; client_group_id: string; close_date: string | null; renewal_date: string | null;
  fee: number | null; fee_currency: Currency; fee_basis: string | null; fee_status: string | null; close_requested_at: string | null; close_note: string | null; close_ack_no: string | null;
  client: { name: string }; team: { name: string };
};
