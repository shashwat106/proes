import type { Role } from "@/types";

// Shared by the People and Teams tabs of People & teams.
export type P = { id: string; email: string; full_name: string; role: Role | null; active: boolean; left_at: string | null; last_day: string | null; developer: boolean };
// left_at is when access ends (the end of last_day). Before then the person is leaving; after it, they have left.
export const hasLeft = (p: P) => !!p.left_at && new Date(p.left_at) <= new Date();
export type T = { id: string; name: string; manager_id: string };
export type M = { team_id: string; user_id: string };

export const LEVELS: [Role, string][] = [["partner", "Partner"], ["admin", "Admin"], ["manager", "Manager"], ["member", "Team member"]];
export const levelName = (r: Role | null) => LEVELS.find(([v]) => v === r)?.[1] ?? "";
export const initials = (n: string) => n.split(" ").map((w) => w[0]).slice(0, 2).join("");

// Partners and admins are in every team; a manager leads and joins any number; a team member is in one or none.
export const teamsOf = (p: P, teams: T[], members: M[]) =>
  teams.filter((t) => t.manager_id === p.id || members.some((m) => m.team_id === t.id && m.user_id === p.id));
