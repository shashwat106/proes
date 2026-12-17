export type ExportProject = {
  code: number; name: string; status: string; close_date: string | null; renewal_date: string | null;
  fee_basis: string | null; fee_status: string | null; fee: number | null; close_requested_at: string | null; closed_at: string | null;
  client: { code: number; name: string } | null; team: { name: string } | null; subs: { status: string; approval: string }[];
};
