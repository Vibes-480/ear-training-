import { describe, expect, it } from "vitest";
import { applyAttempt, type Progress } from "../store/progress";
import { mergeProgress } from "../sync/merge";
import { contextsFor, mixups } from "./mixups";

const empty: Progress = { version: 1, items: {}, confusions: {}, days: {}, sessions: [] };
const att = (correctId: string, answeredId: string, context?: string) => ({ drill: "intervals", part: "interval", correctId, answeredId, ms: 900, at: 1_700_000_000_000, context });

function play(list: [string, string, string?][]): Progress {
  return list.reduce((p, [c, a, ctx]) => applyAttempt(p, att(c, a, ctx)), empty);
}

describe("mix-ups", () => {
  const p = play([
    ["m6", "P5", "desc"],
    ["m6", "P5", "desc"],
    ["m6", "P5", "asc"],
    ["m6", "m6", "asc"],
    ["m6", "m6", "asc"],
    ["M6", "m7", "harm"],
    ["M6", "M6", "harm"],
    ["P4", "other", "asc"],
  ]);

  it("ranks what you mistake for what, overall", () => {
    const m = mixups(p, "intervals", "interval");
    expect(m[0]).toMatchObject({ correctId: "m6", answeredId: "P5", count: 3, asked: 5 });
    expect(m[0].share).toBeCloseTo(0.6);
    expect(m[1]).toMatchObject({ correctId: "M6", answeredId: "m7", count: 1, asked: 2 });
    // "something else" answers aren't a mix-up with a named interval.
    expect(m.some((x) => x.answeredId === "other")).toBe(false);
  });

  it("splits by direction", () => {
    const down = mixups(p, "intervals", "interval", "desc");
    expect(down).toEqual([{ correctId: "m6", answeredId: "P5", count: 2, asked: 2, share: 1 }]);
    const up = mixups(p, "intervals", "interval", "asc");
    expect(up[0]).toMatchObject({ correctId: "m6", answeredId: "P5", count: 1, asked: 3 });
    expect(contextsFor(p, "intervals", "interval")).toEqual(["asc", "desc", "harm"]);
  });

  it("survives cloud-sync merging", () => {
    const other = play([["m3", "M3", "asc"]]);
    const merged = mergeProgress(p, other);
    expect(mixups(merged, "intervals", "interval", "desc")[0].count).toBe(2);
    expect(mixups(merged, "intervals", "interval", "asc").map((x) => x.correctId)).toContain("m3");
    expect(mergeProgress(merged, merged).byContext).toEqual(merged.byContext);
  });
});
