/**
 * #5132, the rest of the motion audit: reduced motion keeps the dissolves (DS §14.5), the tape moves on the UI thread
 * (DS §1.4 п.6), the «liquid» frame answers a choice only (DS §14.3 п.5).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { motion } from "@octo/design-tokens";
import { segmentMove } from "../src/ui/segmentMove";

vi.mock("react-native-reanimated", () => ({ FadeOut: { duration: (ms: number) => ({ reduceMotion: (r: string) => ({ ms, r }) }) }, ReduceMotion: { Never: "never", System: "system" } }));

const SRC = join(__dirname, "../src");
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx?$/.test(n) ? [join(dir, n)] : []));

describe("reduced motion keeps the dissolve (DS §14.5)", () => {
  it("the toast's way out is not skipped by the system setting", async () => {
    const { dissolveOut } = await import("../src/ui/dissolve");
    expect(dissolveOut()).toEqual({ ms: motion.durFast, r: "never" });
  });
  // a shared value, not a layout animation: on the web an entering one keeps its layer hidden for the first frame
  it("the menus, the question's ground, the drawer and the input window dissolve in with reduced motion", () => {
    for (const f of ["ui/overlays.tsx", "ui/confirmDialog.tsx", "nav/NavMenu.tsx", "modules/gutters/draw/InputWindow.tsx"]) expect(readFileSync(join(SRC, f), "utf8"), f).toMatch(/= useReducedFadeIn\(/);
  });
  it("the toast goes out by a dissolve also with reduced motion", () => expect(readFileSync(join(SRC, "ui/overlays.tsx"), "utf8")).toMatch(/function ToastView[\s\S]*?<Animated.View exiting=\{dissolveOut\(\)\}/));
  it("no other fade is switched off by «reduced motion»", () => {
    // ui/surfaces.tsx is another direction's file: listed in #5132, not changed here
    const left = ["ui/surfaces.tsx"];
    // DS §14.2: with reduced motion the question goes at once — the answer is not waited for
    const bad = files(SRC)
      .filter((f) => !left.some((l) => f.endsWith(l)))
      .flatMap((f) => (readFileSync(f, "utf8").match(/(entering|exiting)=\{reduce \? undefined : Fade(In|Out)[^}]*\}/g) ?? []).map((m) => `${f.slice(SRC.length + 1)}: ${m}`))
      // the way in of these layers dissolves by useReducedFadeIn (above)
      .filter((m) => !/^(ui\/(confirmDialog|overlays)|nav\/NavMenu|modules\/gutters\/draw\/InputWindow)\.tsx: entering=\{reduce \? undefined : FadeIn\.duration\(motion\.dur(Fast|Base)\)\}/.test(m))
      // a layer over the screen (the question, a menu, the drawer, the input window) goes at once with reduced motion: leaving, it would take the next press (DS §14.4)
      .filter((m) => !/^(ui\/(confirmDialog|overlays)|nav\/NavMenu|modules\/gutters\/draw\/InputWindow)\.tsx: exiting=\{reduce \? undefined : FadeOut\.duration\(motion\.durFast\)\}/.test(m))
      // the sheet's ground: with reduced motion it dissolves together with the sheet (scrimFollow), its own FadeIn is off
      .filter((m) => m !== "ui/overlays.tsx: entering={reduce ? undefined : FadeIn.duration(motion.durBase)}");
    expect(bad).toEqual([]);
  });
});

describe("the tape moves on the UI thread (DS §1.4 п.6)", () => {
  const src = readFileSync(join(SRC, "modules/gutters/draw/Tape.tsx"), "utf8");
  it("no frame loop on the JS thread: the glide is withTiming on a shared value, on the token's curve", () => {
    expect(src).not.toMatch(/requestAnimationFrame/);
    expect(src).toMatch(/withTiming\(to - base\.current, \{ duration: motion\.durBase, easing: Easing\.bezier\(\.\.\.motion\.easeOut\) \}/);
  });
  it("a late `cross` / `land` of a stopped glide does not move the tape under a new touch", () => {
    expect(src).toMatch(/if \(id !== run\.current\) return;/);
    expect(src).toMatch(/scheduleOnRN\(land, to, id\)/);
  });
});

describe("the frame of Segmented (DS §14.2, §14.3 п.5)", () => {
  it("another choice flows", () => expect(segmentMove({ was: "a", value: "b", reduce: false, hasFrame: true })).toBe("flow"));
  it("the same choice, another layout (width, font, a count in a label) — it is just there", () => expect(segmentMove({ was: "a", value: "a", reduce: false, hasFrame: true })).toBe("snap"));
  it("no frame yet, or reduced motion — at once", () => {
    expect(segmentMove({ was: undefined, value: "a", reduce: false, hasFrame: false })).toBe("snap");
    expect(segmentMove({ was: "a", value: "b", reduce: true, hasFrame: true })).toBe("snap");
  });
});
