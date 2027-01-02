import { expect, test } from "vitest";
import { blankFor, newPlan, newRow } from "../src/state";

const busy = () => ({ ...newPlan("umad", "gear", "7.5", "WAR"), name: "Mine", killTimes: { p1: 1 }, rows: [{ ...newRow("Real pull", [{ id: "a", actionId: "heavy-swing" }]), log: true as const }, newRow("Rotation B")] });

test("another fight starts with one empty row and the same job", () => {
  const old = busy(), next = blankFor(old, "tea", "tea-gear", false);
  expect(next).toMatchObject({ fightId: "tea", gearSetId: "tea-gear", job: "WAR", focus: null, name: "Untitled plan" });
  expect(next.rows).toMatchObject([{ label: "Rotation A", steps: [] }]);
  expect(next.rows[0]!.log ?? next.killTimes).toBeUndefined();
  expect(next.id).not.toBe(old.id);
});

test("a saved plan is never replaced, even an empty one", () => {
  const empty = { ...newPlan("umad", "gear", "7.5"), name: "Mine" };
  expect(blankFor(empty, "tea", "g", true).id).not.toBe(empty.id);
  expect(blankFor(empty, "tea", "g", false)).toMatchObject({ id: empty.id, name: "Mine" });
});
