// Shapes shared across features. Feature-only shapes live in the feature's own *.types.ts.

export type Currency = "INR" | "USD";
export type Role = "partner" | "admin" | "senior" | "member";
export type Me = { id: string; email: string; full_name: string; role: Role | null; active: boolean; left_at: string | null; developer: boolean };

export type Status = "not_started" | "in_progress" | "submitted" | "closed";
export type Category = "statutory" | "non_statutory" | "meeting";

// role comes with the pickers' lists (who may be doer or reviewer); a subproject's own doer and reviewer have none.
export type Person = { id: string; full_name: string; role?: Role };

// A subproject as the lists and the work window read it (see SUB_SELECT).
export type Sub = {
  id: string;
  code: string;
  name: string;
  category: Category;
  due: string;
  status: Status;
  approval: "pending" | "approved" | "rejected";
  ack_no: string | null;
  date_filed: string | null;
  // Empty until someone in the team picks (Billing and archive, Excel imports).
  doer: Person | null;
  reviewer: Person | null;
  is_billing: boolean;
  project: { id: string; code: number; name: string; team_id: string; client: { name: string } };
};
