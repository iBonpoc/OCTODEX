/** #5381 (founder 25.12: «логотип обрезан с обеих сторон»): the client page's logo box. Red before: a fixed square with `cover`. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component } from "@octo/design-tokens";
import { logoBox } from "../src/features/logoBox";

const side = component.logo / 2;

describe("logoBox", () => {
  it("a wide logo gets a wider box, up to `logo`; a wider still one is shown smaller in it", () => {
    expect(logoBox(300, 200)).toEqual({ width: side * 1.5, height: side });
    expect(logoBox(1000, 200)).toEqual({ width: component.logo, height: side });
  });
  it("a tall, a square and an unknown one — a square box", () => {
    for (const [w, h] of [[100, 400], [200, 200], [undefined, undefined]] as const) expect(logoBox(w, h)).toEqual({ width: side, height: side });
  });
  it("the client page fits the picture into the box, never crops it", () => {
    expect(readFileSync(join(__dirname, "../src/app/p/[token].tsx"), "utf8")).toMatch(/testID="portal-logo"[^>]*resizeMode="contain"/);
  });
});
