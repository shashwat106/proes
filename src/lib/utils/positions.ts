import type { Person, Role } from "@/types";

// Who may hold each position on a subproject (the firm's rule, 2026-12-20). The database checks the same.
// The doer is a Team member, a Senior or a Partner (partners since 2026-12-30: some teams have only partners);
// the reviewer a Senior or a Partner; never the same person. A blank doer goes to a partner only as a last choice.
export const canDoLevel = (r: Role | null | undefined) => r === "member" || r === "senior" || r === "partner";
export const canReviewLevel = (r: Role | null | undefined) => r === "senior" || r === "partner";
export const canDo = (p: Person) => canDoLevel(p.role);
export const canReview = (p: Person) => canReviewLevel(p.role);

export const doers = (people: Person[]) => people.filter(canDo);
export const reviewers = (people: Person[]) => people.filter(canReview);
