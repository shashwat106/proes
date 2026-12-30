export type ExportProject = {
  code: number; code_suffix: string; name: string; status: string; close_date: string | null; renewal_date: string | null;
  fee_basis: string | null; fee_status: string | null; fee: number | null; fee_currency: string; close_requested_at: string | null; closed_at: string | null;
  client: { code: number; name: string; category: string } | null; team: { name: string } | null; progress: { live: number; closed: number }[];
};
