import { describe, expect, it } from "vitest";
import { degIn, MARK_IN, measuredAngle } from "../src/modules/gutters/draw/triangleCount";
import { angleFromMarks } from "../src/modules/gutters/canvas/cornerAngle";

// #3442, spec 77 §4.1 / §7: «Как мерили» — marks on the walls (default, L = 3 ft), three sides (3 ft by default, not the whole gutter), an angle finder
describe("С1, С2, С5: the corner measured on site — one result whatever the way", () => {
  it("L by default is 3 ft (36″)", () => expect(MARK_IN).toBe(36));
  it("С1: marks 36″, between them 49 11/16″ — 87.3° (as angleFromMarks)", () => {
    const c = 49 + 11 / 16;
    expect(measuredAngle({ way: "marks", outside: false, a: 36, c })).toBe(87.3);
    expect(measuredAngle({ way: "marks", outside: false, a: 36, c })).toBe(angleFromMarks(36, c));
  });
  // the chord exactly (the spec's 50 15/16″ is it to a sixteenth: 90.1°)
  const chord = (deg: number) => 2 * 36 * Math.sin((deg * Math.PI) / 360);
  it("marks 36″: 90° and 135°; the spec's 50 15/16″ and 66 ½″ — as angleFromMarks, within 0.1°", () => {
    expect(measuredAngle({ way: "marks", outside: false, a: 36, c: chord(90) })).toBe(90);
    expect(measuredAngle({ way: "marks", outside: false, a: 36, c: chord(135) })).toBe(135);
    for (const c of [50 + 15 / 16, 66.5]) expect(measuredAngle({ way: "marks", outside: false, a: 36, c })).toBe(angleFromMarks(36, c));
    expect(Math.abs(measuredAngle({ way: "marks", outside: false, a: 36, c: 50 + 15 / 16 })! - 90)).toBeLessThanOrEqual(0.1);
  });
  it("С2: an outside corner from the extension of wall A — 50 15/16″ is a turn of 90°, the angle 90°", () => {
    expect(measuredAngle({ way: "marks", outside: true, a: 36, c: chord(90) })).toBe(90);
    expect(measuredAngle({ way: "marks", outside: true, a: 36, c: 50 + 15 / 16 })).toBe(angleFromMarks(36, 50 + 15 / 16, true));
    // a turn of 45° (an outside 135°): c = 2·36·sin 22.5°
    expect(measuredAngle({ way: "marks", outside: true, a: 36, c: 2 * 36 * Math.sin((22.5 * Math.PI) / 180) })).toBe(135);
  });
  it("three sides: 3 ft, 3 ft and 4 ft 2 7/8″ → 90°; 3 ft and 4 ft with 5 ft → 90° (3-4-5)", () => {
    expect(measuredAngle({ way: "tri", outside: false, a: 36, b: 36, c: 50.9117 })).toBe(90);
    expect(measuredAngle({ way: "tri", outside: false, a: 36, b: 48, c: 60 })).toBe(90);
  });
  it("С5: c = 80″ at L = 36″ makes no triangle — null, the angle stays", () => {
    expect(measuredAngle({ way: "marks", outside: false, a: 36, c: 80 })).toBeNull();
    expect(measuredAngle({ way: "tri", outside: false, a: 36, b: 36, c: 80 })).toBeNull();
    expect(measuredAngle({ way: "marks", outside: false, a: 36, c: 0 })).toBeNull();
  });
  it("an angle finder: as typed, to 0.1°; out of 20°…180° — null", () => {
    expect(measuredAngle({ way: "finder", outside: false, deg: 87.34 })).toBe(87.3);
    expect(measuredAngle({ way: "finder", outside: true, deg: 135 })).toBe(135);
    expect(measuredAngle({ way: "finder", outside: false, deg: 12 })).toBeNull();
    expect(measuredAngle({ way: "finder", outside: false, deg: null })).toBeNull();
  });
  it("the degrees as typed: «87.3», «87,3», «87°»", () => {
    expect(degIn("87.3")).toBe(87.3);
    expect(degIn("87,3")).toBe(87.3);
    expect(degIn("87°")).toBe(87);
    expect(degIn("")).toBeNull();
    expect(degIn("abc")).toBeNull();
  });
});
