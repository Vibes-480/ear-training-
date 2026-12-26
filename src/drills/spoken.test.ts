import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIGS } from "./config";
import { generate } from "./generate";
import { matchSpoken, normalize } from "./spoken";
import type { Choice, DrillConfigs, DrillId } from "./types";
import { CHORDS, INTERVALS, INVERSION_NAMES, SCALES } from "../theory/catalog";

const s = { randomKey: true, fixedRoot: 0, randomRegister: true, tempo: 90 };
const ans = (alts: string[], choices: Choice[], drill: DrillId, part = "x") => {
  const r = matchSpoken(alts, choices, drill, part);
  return r.kind === "answer" ? r.id : r.kind === "command" ? `cmd:${r.command}` : null;
};

const intervalChoices = INTERVALS.map((i) => ({ id: i.id, label: i.name, sub: i.short }));

describe("normalize", () => {
  it("spells numbers and symbols", () => {
    expect(normalize("Perfect 4th")).toEqual(["perfect", "4"]);
    expect(normalize("B♭ major seventh")).toEqual(["b", "flat", "major", "7"]);
    expect(normalize("a try tone")).toEqual(["a", "tritone"]);
  });
});

describe("intervals", () => {
  const cases: [string, string][] = [
    ["perfect fourth", "P4"],
    ["Perfect 4th", "P4"],
    ["perfect for", "P4"],
    ["major third", "M3"],
    ["major 3rd", "M3"],
    ["minor sixth", "m6"],
    ["minor 6th", "m6"],
    ["tritone", "TT"],
    ["augmented fourth", "TT"],
    ["diminished fifth", "TT"],
    ["octave", "P8"],
    ["perfect octave", "P8"],
    ["perfect eighth", "P8"],
    ["minor second", "m2"],
    ["half step", "m2"],
    ["whole step", "M2"],
    ["major seventh", "M7"],
    ["minor ninth", "m9"],
    ["perfect fifth", "P5"],
    ["fifth", "P5"],
    ["it's a major third, no, a perfect fourth", "P4"],
    ["major thirteenth", "M13"],
  ];
  it.each(cases)("%s → %s", (said, id) => expect(ans([said], intervalChoices, "intervals")).toBe(id));

  it("asks for the quality when a bare number is ambiguous", () => {
    expect(ans(["sixth"], intervalChoices, "intervals")).toBeNull();
    const onlyMajorSixth = intervalChoices.filter((c) => ["M6", "P5", "P4"].includes(c.id));
    expect(ans(["sixth"], onlyMajorSixth, "intervals")).toBe("M6");
  });

  it("ignores intervals that aren't offered", () => {
    const few = intervalChoices.filter((c) => ["M3", "P5"].includes(c.id));
    expect(ans(["minor sixth"], few, "intervals")).toBeNull();
  });

  it("tries the recogniser's other guesses", () => {
    expect(ans(["perfect forth grade", "perfect fourth"], intervalChoices, "intervals")).toBe("P4");
  });

  it("understands commands said on their own", () => {
    expect(ans(["again"], intervalChoices, "intervals")).toBe("cmd:replay");
    expect(ans(["play it again"], intervalChoices, "intervals")).toBe("cmd:replay");
    expect(ans(["next"], intervalChoices, "intervals")).toBe("cmd:next");
    expect(ans(["hello there friend"], intervalChoices, "intervals")).toBeNull();
  });
});

describe("other drills", () => {
  const chordChoices = CHORDS.map((c) => ({ id: c.id, label: c.name, sub: c.symbol || "maj" }));
  it.each([
    ["dominant seven", "dom7"],
    ["dominant 7th", "dom7"],
    ["major seven", "maj7"],
    ["minor seven", "min7"],
    ["minor major seven", "mMaj7"],
    ["half diminished", "m7b5"],
    ["diminished seventh", "dim7"],
    ["major", "maj"],
    ["augmented", "aug"],
    ["sus four", "sus4"],
  ])("chord: %s → %s", (said, id) => expect(ans([said], chordChoices, "chords", "quality")).toBe(id));

  it("inversions", () => {
    const inv = [0, 1, 2, 3].map((i) => ({ id: String(i), label: INVERSION_NAMES[i] }));
    expect(ans(["first inversion"], inv, "chords", "inversion")).toBe("1");
    expect(ans(["root position"], inv, "chords", "inversion")).toBe("0");
    expect(ans(["third inversion"], inv, "chords", "inversion")).toBe("3");
  });

  it("scales by either name", () => {
    const sc = SCALES.map((x) => ({ id: x.id, label: x.name }));
    expect(ans(["dorian"], sc, "scales")).toBe("dorian");
    expect(ans(["ionian"], sc, "scales")).toBe("ionian");
    expect(ans(["natural minor"], sc, "scales")).toBe("aeolian");
    expect(ans(["harmonic minor"], sc, "scales")).toBe("harmMinor");
    expect(ans(["whole tone"], sc, "scales")).toBe("wholeTone");
  });

  it("scale degrees and numerals", () => {
    const deg = ["1", "2", "b3", "3", "4", "#4", "5", "b7"].map((d) => ({ id: d, label: d.replace("b", "♭").replace("#", "♯") }));
    expect(ans(["flat three"], deg, "functional", "major")).toBe("b3");
    expect(ans(["three"], deg, "functional", "major")).toBe("3");
    expect(ans(["sharp four"], deg, "functional", "major")).toBe("#4");
    const nums = ["I", "ii", "IV", "V", "vi", "♭VII", "II"].map((n) => ({ id: n, label: n }));
    expect(ans(["four"], nums, "progressions", "major")).toBe("IV");
    expect(ans(["flat seven"], nums, "progressions", "major")).toBe("♭VII");
    expect(ans(["minor two"], nums, "progressions", "major")).toBe("ii");
    expect(ans(["major two"], nums, "progressions", "major")).toBe("II");
    expect(ans(["two"], nums, "progressions", "major")).toBeNull();
  });

  it("note names", () => {
    const notes = ["C", "C♯/D♭", "D", "E♭/D♯", "E", "F", "F♯/G♭", "G", "A♭/G♯", "A", "B♭/A♯", "B"].map((l, i) => ({ id: String(i), label: l }));
    expect(ans(["C sharp"], notes, "pitch")).toBe("1");
    expect(ans(["B flat"], notes, "pitch")).toBe("10");
    expect(ans(["G"], notes, "pitch")).toBe("7");
    expect(ans(["F#"], notes, "pitch")).toBe("6");
  });

  it("chord tones, cadences, tuning", () => {
    const tones = [["1", "Root"], ["3", "3rd"], ["5", "5th"], ["7", "7th"], ["9", "9th"]].map(([id, label]) => ({ id, label }));
    expect(ans(["the third"], tones, "chordtones", "tone")).toBe("3");
    expect(ans(["root"], tones, "chordtones", "tone")).toBe("1");
    const cad = ["Authentic", "Plagal", "Half", "Deceptive"].map((l) => ({ id: l.toLowerCase(), label: l }));
    expect(ans(["plagal"], cad, "progressions", "cadence")).toBe("plagal");
    const tun = [{ id: "flat", label: "Flat" }, { id: "in", label: "In tune" }, { id: "sharp", label: "Sharp" }];
    expect(ans(["in tune"], tun, "tuning", "tuning")).toBe("in");
    expect(ans(["sharp"], tun, "tuning", "tuning")).toBe("sharp");
  });

  it("every choice in every drill can be said by reading its button", () => {
    const drills: DrillId[] = ["intervals", "chords", "scales", "pitch", "progressions", "functional", "chordtones", "tuning"];
    const cfgs: DrillConfigs = {
      ...DEFAULT_CONFIGS,
      intervals: { ...DEFAULT_CONFIGS.intervals, enabled: INTERVALS.map((i) => i.id) },
      chords: { ...DEFAULT_CONFIGS.chords, enabled: CHORDS.map((c) => c.id), askInversion: true },
      scales: { ...DEFAULT_CONFIGS.scales, enabled: SCALES.map((x) => x.id) },
    };
    for (const drill of drills) {
      for (let k = 0; k < 15; k++) {
        const q = generate(drill, cfgs, s, { rng: Math.random, weight: () => 1 });
        for (const part of q.parts) {
          for (const c of part.choices) {
            // Pitch labels like "C♯/D♭": read the first name.
            const said = drill === "pitch" ? c.label.split("/")[0] : c.label;
            expect(ans([said], part.choices, drill, part.key), `${drill}: "${said}"`).toBe(c.id);
          }
        }
      }
    }
  });
});
