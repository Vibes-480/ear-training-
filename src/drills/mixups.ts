// "What do I mistake for what?": ranked mix-ups from recorded answers.

import type { Progress } from "../store/progress";
import type { DrillId } from "./types";

export interface Mixup {
  /** What was played. */
  correctId: string;
  /** What you answered instead. */
  answeredId: string;
  /** Times you gave that answer. */
  count: number;
  /** Times the played item was asked (in this context). */
  asked: number;
  /** count / asked */
  share: number;
}

/** Per-item asked/correct counts and wrong answers, overall or for one context ("asc", "desc", "harm"). */
export function answerTable(
  p: Progress,
  drill: string,
  part: string,
  context?: string,
): { asked: Record<string, number>; correct: Record<string, number>; wrong: Record<string, Record<string, number>> } {
  const asked: Record<string, number> = {};
  const correct: Record<string, number> = {};
  const wrong: Record<string, Record<string, number>> = {};
  if (context) {
    const table = p.byContext?.[`${drill}:${part}:${context}`] ?? {};
    for (const [id, row] of Object.entries(table)) {
      asked[id] = row.asked;
      const misses = Object.values(row.wrong).reduce((a, b) => a + b, 0);
      correct[id] = row.asked - misses;
      wrong[id] = { ...row.wrong };
    }
    return { asked, correct, wrong };
  }
  const prefix = `${drill}:${part}:`;
  for (const [key, stat] of Object.entries(p.items)) {
    if (!key.startsWith(prefix)) continue;
    const id = key.slice(prefix.length);
    asked[id] = stat.attempts;
    correct[id] = stat.correct;
  }
  for (const [id, row] of Object.entries(p.confusions[`${drill}:${part}`] ?? {})) wrong[id] = { ...row };
  return { asked, correct, wrong };
}

/** Mix-ups, most frequent first (ties: the larger share first). "Something else" answers are left out. */
export function mixups(p: Progress, drill: string, part: string, context?: string): Mixup[] {
  const t = answerTable(p, drill, part, context);
  const out: Mixup[] = [];
  for (const [correctId, row] of Object.entries(t.wrong)) {
    const asked = t.asked[correctId] ?? 0;
    for (const [answeredId, count] of Object.entries(row)) {
      if (answeredId === "other" || answeredId === "miss" || count <= 0) continue;
      out.push({ correctId, answeredId, count, asked, share: asked ? count / asked : 0 });
    }
  }
  return out.sort((a, b) => b.count - a.count || b.share - a.share);
}

/** Contexts recorded for a drill, in a sensible order. */
export function contextsFor(p: Progress, drill: string, part: string): string[] {
  const order = ["asc", "desc", "harm"];
  const found = Object.keys(p.byContext ?? {})
    .filter((k) => k.startsWith(`${drill}:${part}:`))
    .map((k) => k.split(":")[2]);
  return order.filter((c) => found.includes(c)).concat(found.filter((c) => !order.includes(c)));
}

export const CONTEXT_NAMES: Record<string, string> = { asc: "Going up", desc: "Going down", harm: "Together" };

/** Drills where a mix-up can be practised on its own (their options are a plain list of items). */
export function canPractisePair(drill: DrillId, part: string): boolean {
  if (drill === "chords") return part === "quality";
  if (drill === "progressions") return false;
  return ["intervals", "scales", "pitch", "functional", "chordtones"].includes(drill);
}
