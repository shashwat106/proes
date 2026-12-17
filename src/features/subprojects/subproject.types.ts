// Search results at the top of the Teams page.
export type Found = {
  projects: { id: string; code: number; name: string; client: string; team_id: string; team: string }[];
  subs: { id: string; code: string; name: string; due: string; status: string; project_id: string; project: string; team_id: string; team: string }[];
};
