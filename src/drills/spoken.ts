// Turns what the speech recogniser heard ("perfect fourth", "flat seven",
// "C sharp", "dominant 7") into one of the current question's choices.

import { INTERVALS } from "../theory/catalog";
import type { Choice, DrillId } from "./types";

export type SpokenResult = { kind: "answer"; id: string } | { kind: "command"; command: "replay" | "next" } | { kind: "none" };

const NUMBER_WORDS: Record<string, number> = {
  one: 1, first: 1, unison: 1,
  two: 2, second: 2,
  three: 3, third: 3,
  four: 4, fourth: 4, for: 4, fore: 4,
  five: 5, fifth: 5,
  six: 6, sixth: 6,
  seven: 7, seventh: 7,
  eight: 8, eighth: 8,
  nine: 9, ninth: 9,
  ten: 10, tenth: 10,
  eleven: 11, eleventh: 11,
  twelve: 12, twelfth: 12,
  thirteen: 13, thirteenth: 13,
};

const SYNONYMS: Record<string, string> = {
  maj: "major", majors: "major",
  min: "minor", mine: "minor", minus: "minor", miner: "minor",
  aug: "augmented", augment: "augmented",
  dim: "diminished", diminish: "diminished",
  dom: "dominant",
  flats: "flat", sharps: "sharp",
  perfects: "perfect",
  routes: "root", route: "root",
};

/** Lower-case words with musical symbols spelled out and numbers as digits. */
export function normalize(text: string): string[] {
  const spaced = text
    .toLowerCase()
    .replace(/♭/g, " flat ")
    .replace(/♯|#/g, " sharp ")
    .replace(/°/g, " diminished ")
    .replace(/ø/g, " half diminished ")
    .replace(/(\d+)(st|nd|rd|th)\b/g, "$1")
    .replace(/try\s?tone|tri\s?tone|tritones/g, "tritone")
    .replace(/half[\s-]?step|semi\s?tone/g, "halfstep")
    .replace(/whole[\s-]?step|whole\s?tone/g, "wholestep")
    .replace(/in[\s-]tune/g, "intune")
    .replace(/[^a-z0-9 ]+/g, " ");
  return spaced
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => SYNONYMS[w] ?? w)
    .map((w) => (w in NUMBER_WORDS ? String(NUMBER_WORDS[w]) : w));
}

const COMMANDS: { words: string[]; command: "replay" | "next" }[] = [
  { words: ["again", "repeat", "replay", "play"], command: "replay" },
  { words: ["next", "continue", "skip"], command: "next" },
];

function command(words: string[]): SpokenResult | null {
  if (words.length > 4) return null;
  for (const c of COMMANDS) if (words.some((w) => c.words.includes(w))) return { kind: "command", command: c.command };
  return null;
}

// ---------------------------------------------------------------------------
// Intervals: quality + number → semitones.

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const PERFECT = new Set([1, 4, 5, 8, 11, 12]);

function intervalSemitones(quality: string | null, n: number): number | null {
  if (n < 1 || n > 15) return null;
  const base = MAJOR_SCALE[(n - 1) % 7] + 12 * Math.floor((n - 1) / 7);
  if (PERFECT.has(n)) {
    if (!quality || quality === "perfect") return base;
    if (quality === "augmented") return base + 1;
    if (quality === "diminished") return base - 1;
    return null;
  }
  if (quality === "major") return base;
  if (quality === "minor") return base - 1;
  if (quality === "augmented") return base + 1;
  if (quality === "diminished") return base - 2;
  return null;
}

function matchInterval(words: string[], choices: Choice[]): string | null {
  const offered = INTERVALS.filter((i) => choices.some((c) => c.id === i.id));
  const bySemis = (s: number | null) => (s === null ? null : offered.find((i) => i.semitones === s)?.id ?? null);
  if (words.includes("tritone")) return bySemis(6);
  if (words.includes("octave")) return bySemis(12);
  if (words.includes("halfstep")) return bySemis(1);
  if (words.includes("wholestep")) return bySemis(2);
  const qualities = ["perfect", "major", "minor", "augmented", "diminished"];
  // Read "quality number" pairs; the last complete one wins (people correct themselves).
  let found: string | null = null;
  let quality: string | null = null;
  for (const w of words) {
    if (qualities.includes(w)) quality = w;
    else if (/^\d+$/.test(w)) {
      const n = Number(w);
      const id = bySemis(intervalSemitones(quality, n));
      if (id) found = id;
      else if (!quality) {
        // Just a number ("sixth"): fine when only one offered interval has it.
        const candidates = offered.filter((i) => Number(i.degree.replace(/\D/g, "")) === n);
        if (candidates.length === 1) found = candidates[0].id;
      }
      quality = null;
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// Scale degrees and Roman numerals: accidental + number.

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7 };

function degreeOf(label: string): { acc: number; n: number; quality: "major" | "minor" | "diminished" } | null {
  const m = /^(♭|♯|b|#)?([ivIV]+|\d+)(°)?$/.exec(label.trim());
  if (!m) return null;
  const acc = m[1] === "♭" || m[1] === "b" ? -1 : m[1] ? 1 : 0;
  const roman = m[2];
  const n = /\d/.test(roman) ? Number(roman) : ROMAN[roman.toLowerCase()];
  if (!n) return null;
  const quality = m[3] ? "diminished" : /^\d/.test(roman) || roman === roman.toUpperCase() ? "major" : "minor";
  return { acc, n, quality };
}

function matchDegree(words: string[], choices: Choice[], isNumeral: boolean): string | null {
  let acc = 0;
  let quality: string | null = null;
  let found: string | null = null;
  for (const w of words) {
    if (w === "flat") acc = -1;
    else if (w === "sharp") acc = 1;
    else if (w === "major" || w === "minor" || w === "diminished") quality = w;
    else if (/^\d+$/.test(w)) {
      const n = Number(w);
      const matches = choices.filter((c) => {
        const d = degreeOf(c.label);
        return d && d.n === n && d.acc === acc;
      });
      const pick = isNumeral && matches.length > 1 && quality ? matches.find((c) => degreeOf(c.label)!.quality === quality) : matches.length === 1 ? matches[0] : null;
      if (pick) found = pick.id;
      acc = 0;
      quality = null;
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// Note names: letter + accidental → pitch class.

const LETTER_WORDS: Record<string, number> = {
  c: 0, see: 0, sea: 0, si: 0,
  d: 2, dee: 2, the: 2,
  e: 4, ee: 4,
  f: 5, ef: 5, eff: 5, if: 5,
  g: 7, gee: 7, ji: 7,
  a: 9, ay: 9, eh: 9,
  b: 11, be: 11, bee: 11,
};

function matchNote(words: string[], choices: Choice[]): string | null {
  let found: string | null = null;
  for (let i = 0; i < words.length; i++) {
    const base = LETTER_WORDS[words[i]];
    if (base === undefined) continue;
    const next = words[i + 1];
    const pc = (((base + (next === "sharp" ? 1 : next === "flat" ? -1 : 0)) % 12) + 12) % 12;
    if (choices.some((c) => c.id === String(pc))) found = String(pc);
  }
  return found;
}

// ---------------------------------------------------------------------------
// Everything else: the choice whose words were all said, longest first.

function labelVariants(c: Choice): string[][] {
  // "Major (Ionian)" can be said as either name; the short symbol counts too.
  const parts = [c.label.replace(/\(.*\)/, ""), ...(c.label.match(/\(([^)]+)\)/g) ?? []).map((x) => x.slice(1, -1))];
  if (c.sub && /[a-z]/i.test(c.sub) && c.sub.length > 2) parts.push(c.sub);
  return parts.map((p) => normalize(p)).filter((p) => p.length);
}

function inOrder(words: string[], v: string[]): boolean {
  for (let i = 0; i + v.length <= words.length; i++) if (v.every((w, k) => words[i + k] === w)) return true;
  return false;
}

function matchGeneric(words: string[], choices: Choice[]): string | null {
  const said = new Set(words);
  let best: { id: string; score: number } | null = null;
  let tied = false;
  for (const c of choices) {
    let score = 0;
    for (const v of labelVariants(c)) {
      // More words matched wins ("minor major 7" over "minor 7"); said in the right order breaks ties.
      if (v.every((w) => said.has(w))) score = Math.max(score, v.length + (inOrder(words, v) ? 0.5 : 0));
    }
    if (!score) continue;
    if (!best || score > best.score) {
      best = { id: c.id, score };
      tied = false;
    } else if (score === best.score && c.id !== best.id) tied = true;
  }
  // Two choices fit equally well (e.g. just "diminished" with both diminished scales): don't guess.
  return best && !tied ? best.id : null;
}

/**
 * Match recogniser alternatives (best first) against the current choices.
 * Commands ("again", "next") only count when said on their own.
 */
export function matchSpoken(alternatives: string[], choices: Choice[], drill: DrillId, partKey: string): SpokenResult {
  for (const alt of alternatives) {
    const words = normalize(alt);
    if (!words.length) continue;
    let id: string | null = null;
    if (drill === "intervals") id = matchInterval(words, choices);
    else if (drill === "functional") id = matchDegree(words, choices, false);
    else if (drill === "progressions" && partKey !== "cadence") id = matchDegree(words, choices, true);
    else if (drill === "pitch") id = matchNote(words, choices);
    if (!id) id = matchGeneric(words, choices);
    if (id) return { kind: "answer", id };
  }
  for (const alt of alternatives) {
    const c = command(normalize(alt));
    if (c) return c;
  }
  return { kind: "none" };
}

/** What to say for a choice, for the hint under the buttons. */
export function sayHint(drill: DrillId): string {
  switch (drill) {
    case "intervals":
      return "Say the interval, e.g. “perfect fourth”, “minor sixth” or “tritone”.";
    case "chords":
      return "Say the chord, e.g. “dominant seven” or “half diminished”.";
    case "progressions":
      return "Say the numeral, e.g. “four”, “flat seven”, or “minor two”.";
    case "functional":
      return "Say the degree, e.g. “five” or “flat three”.";
    case "pitch":
      return "Say the note, e.g. “C sharp” or “B flat”.";
    case "chordtones":
      return "Say the chord tone, e.g. “third” or “seventh”.";
    default:
      return "Say the answer as it's written on a button.";
  }
}

export const _internal = { intervalSemitones, degreeOf };
