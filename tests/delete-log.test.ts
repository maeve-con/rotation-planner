import { expect, it } from "vitest";
import { newPlan, reducer, type History } from "../src/state";

const on = (fightId: string) => newPlan(fightId, "x", "7.58");
it("deleting a log takes it out of undo, and only closes a plan that uses it", () => {
  const [a, b, c, next] = [on("umad"), on("log-x-1"), on("top"), on("umad")];
  const h: History = { past: [a, b], plan: c, future: [b], saved: c };
  expect(reducer(h, { do: "drop-fight", fightId: "log-x-1", next })).toEqual({ past: [a], plan: c, future: [], saved: c });
  expect(reducer({ ...h, plan: b, saved: null }, { do: "drop-fight", fightId: "log-x-1", next })).toEqual({ past: [a], plan: next, future: [], saved: next });
});
