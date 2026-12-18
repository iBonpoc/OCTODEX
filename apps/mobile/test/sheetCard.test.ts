/**
 * DS §6.1 «L1 в шторке» (#4120, вариант Г; design-reviewer — три условия): a `Card` straight on a sheet's glass is `surf` with a
 * hairline `bd` frame and no shadow (on the light theme a shadowed card melted into the glass). (1) `Sheet` tells its content it
 * lies on the glass (`SheetGround`), a `Card` reads it and hands `false` on; (2) the frame widens the gap to the card's nested
 * surfaces — `NestRadius` gets the frame (DS §6.1а); (3) no field lies in a card inside a sheet (DS §11 п.17б, #1411): a field in a
 * framed card on glass would be a third plate.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { component, nestedRadius, rhythm, space } from "@octo/design-tokens";
import { NEST_OUTERS } from "../src/ui/nestedRadiusPairs";

const SRC = join(__dirname, "..", "src");
const read = (f: string) => readFileSync(join(SRC, f), "utf8");

describe("a card on a sheet's glass (DS §6.1, #4120)", () => {
  it("Sheet puts its glass under SheetGround", () => {
    expect(read("ui/overlays.tsx")).toMatch(/<SheetGround>\s*<Glass/);
  });
  it("Card: on the glass — bd frame, no shadow; its content is not on the glass", () => {
    const s = read("ui/surfaces.tsx");
    expect(s).toMatch(/const onSheet = useOnSheet\(\) && !inner;/);
    expect(s).toMatch(/borderColor: onSheet \? c\.bd : "transparent"/);
    // #4661: no card has a shadow now (only what floats) — on the glass and on the ground alike
    expect(s.slice(s.indexOf("export function Card("), s.indexOf("export function RowView("))).not.toMatch(/shadow(Color|Opacity|Radius|Offset)|elevation/);
    expect(s.match(/<SheetGround on=\{false\}>\{children\}<\/SheetGround>/g)?.length).toBe(2);
    expect(s.match(/border=\{frame\}/g)?.length).toBe(2);
  });
  it("the pair: the sheet's 8, the card's 16, a hairline frame → 4 (the floor); the frame is the hairline token", () => {
    expect(NEST_OUTERS.cardOnSheet).toEqual({ r: nestedRadius(component.sheetRadius, space[4]), pad: rhythm.cardPad, border: component.hairline });
    expect(NEST_OUTERS.cardOnSheet.r).toBe(8);
    expect(nestedRadius(NEST_OUTERS.cardOnSheet.r, NEST_OUTERS.cardOnSheet.pad, NEST_OUTERS.cardOnSheet.border)).toBe(4);
  });
});

/** a field component's tag */
const FIELD = /^(TextField|MoneyField|NumberField|SelectField|DateField|PctUsdField|ColorField|PeopleField|MultiValueField|Labeled|ToggleRow)$/;

/** «file:line» of each field lexically inside a non-inner <Card> that is lexically inside a <Sheet> */
function fieldsInSheetCards(src: string, rel: string): string[] {
  const re = /<(\/?)(Sheet|Card|[A-Z]\w*)\b([^<>]*?)(\/?)>/g;
  const stack: string[] = [];
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const [, close, tag, attrs, self] = m;
    if (tag === "Sheet" || tag === "Card") {
      if (close) {
        const i = stack.lastIndexOf(tag === "Card" ? "card" : "sheet");
        if (i >= 0) stack.splice(i);
      } else if (!self) stack.push(tag === "Sheet" ? "sheet" : /\binner\b/.test(attrs) ? "inner" : "card");
    } else if (!close && FIELD.test(tag)) {
      const card = stack.lastIndexOf("card");
      if (card >= 0 && stack.lastIndexOf("sheet") >= 0 && stack.indexOf("sheet") < card) out.push(`${rel}:${src.slice(0, m.index).split("\n").length}`);
    }
  }
  return out;
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("no field in a card inside a sheet (DS §11 п.17б, #1411, #4120)", () => {
  it("the scanner finds one", () => {
    expect(fieldsInSheetCards(`<Sheet>\n<Card>\n<NumberField kind="qty" />\n</Card>\n</Sheet>`, "x")).toEqual(["x:3"]);
    expect(fieldsInSheetCards(`<Sheet>\n<Card>\n<T>1</T>\n</Card>\n<TextField />\n</Sheet>`, "x")).toEqual([]);
    expect(fieldsInSheetCards(`<Card>\n<TextField />\n</Card>\n<Sheet></Sheet>`, "x")).toEqual([]);
  });
  it("none in the app (the Gutters module — its own windows, zone «в»)", () => {
    const bad = ["app", "features", "ui"].flatMap((d) =>
      files(join(SRC, d)).flatMap((f) => fieldsInSheetCards(readFileSync(f, "utf8"), relative(SRC, f).split("\\").join("/"))),
    );
    expect(bad, "DS §11 п.17б: a field in a sheet lies on the glass (`FieldGroup`), not in a `Card`").toEqual([]);
  });
});
