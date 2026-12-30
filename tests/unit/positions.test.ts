import { test } from "node:test";
import assert from "node:assert/strict";
import { canDo, canDoLevel, canReview, canReviewLevel, doers, reviewers } from "@/lib/utils/positions";
import { LEVELS, levelName, teamsOf } from "@/features/employees/employee.model";
import type { Person, Role } from "@/types";

// The firm's rule (2026-12-20): the doer is a Team member, a Senior or (2026-12-30) a Partner, the reviewer a Senior or a Partner.
const ALL: Role[] = ["member", "senior", "partner", "admin"];

test("team members, seniors and partners can be the doer; an admin cannot", () => {
  assert.deepEqual(ALL.filter(canDoLevel), ["member", "senior", "partner"]);
  assert.equal(canDoLevel(null), false);
  assert.equal(canDoLevel(undefined), false);
});

test("only seniors and partners can be the reviewer", () => {
  assert.deepEqual(ALL.filter(canReviewLevel), ["senior", "partner"]);
  assert.equal(canReviewLevel(null), false);
});

test("seniors and partners fit both positions, and an admin fits neither", () => {
  assert.deepEqual(ALL.filter((r) => canDoLevel(r) && canReviewLevel(r)), ["senior", "partner"]);
  assert.equal(canDoLevel("admin") || canReviewLevel("admin"), false);
});

test("the doer and reviewer lists keep order and drop people with no level", () => {
  const people: Person[] = [
    { id: "1", full_name: "Vikram", role: "partner" },
    { id: "2", full_name: "Riya", role: "member" },
    { id: "3", full_name: "Arjun", role: "senior" },
    { id: "4", full_name: "Neha", role: "admin" },
    { id: "5", full_name: "No level" },
  ];
  assert.deepEqual(doers(people).map((p) => p.full_name), ["Vikram", "Riya", "Arjun"]);
  assert.deepEqual(reviewers(people).map((p) => p.full_name), ["Vikram", "Arjun"]);
  assert.equal(canDo(people[4]), false);
  assert.equal(canReview(people[4]), false);
});

test("the level is called Senior, not Manager", () => {
  assert.equal(levelName("senior"), "Senior");
  assert.equal(LEVELS.some(([, name]) => /manager/i.test(name)), false);
  assert.deepEqual(LEVELS.map(([r]) => r).sort(), [...ALL].sort());
});

test("someone can be in several teams; the list follows memberships only", () => {
  const teams = [{ id: "a", name: "Team A" }, { id: "b", name: "Team B" }, { id: "c", name: "Team C" }];
  const members = [{ team_id: "a", user_id: "u" }, { team_id: "c", user_id: "u" }, { team_id: "b", user_id: "x" }];
  const p = { id: "u", full_name: "U", role: "member" } as Parameters<typeof teamsOf>[0];
  assert.deepEqual(teamsOf(p, teams, members).map((t) => t.name), ["Team A", "Team C"]);
  assert.deepEqual(teamsOf({ ...p, id: "nobody" }, teams, members), []);
});
