/**
 * unit:parsedNumberHook — #5065: a field that leaves the screen holds nothing (features/fields.tsx, useParsedNumber): its wrong text goes with
 * it, so the form does not think there is a wrong number in a field that is not there (a removed line of an order). React's hooks
 * run in miniReact; the drawing parts are not needed here.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react-native", () => ({ Platform: { OS: "web" }, View: "View" }));
vi.mock("@/i18n", () => ({ useI18n: () => ({ t: (k: string) => k }) }));
vi.mock("@/ui/controls", () => ({ TextField: "TextField", labelInside: () => null, registerFloatField: () => {} }));
vi.mock("@/ui/numberField", () => ({ NumberBar: "NumberBar" }));
vi.mock("@/ui/primitives", () => ({ T: "T" }));
vi.mock("@/ui/surfaces", () => ({ useFieldColumn: () => false }));
import { render, settle } from "./support/miniReact";
import { useParsedNumber, type OnBad } from "../src/features/fields";
import { parseQuantityAboveZero, type TypedEvent } from "../src/ui/numberInput";

const toText = (q: string) => q;
type Out = ReturnType<typeof useParsedNumber<string>>;
const Field = ({ onBad, onTyped }: { onBad: OnBad; onTyped?: (e: TypedEvent) => void }) =>
  useParsedNumber<string>({ value: "5", toText, parse: parseQuantityAboveZero, emptyValue: undefined, onChange: () => {}, onBad, onTyped });

describe("unit:parsedNumberHook", () => {
  it("a wrong text is told; the field goes — it is told that nothing is wrong", async () => {
    const said: [boolean, boolean][] = [];
    const typed: TypedEvent[] = [];
    const root = render(Field, { onBad: (bad: boolean, over: boolean) => void said.push([bad, over]), onTyped: (e: TypedEvent) => void typed.push(e) });
    (root.out as Out).set("12x");
    await settle();
    expect(said.at(-1)).toEqual([true, false]);
    root.unmount();
    expect(said.at(-1)).toEqual([false, false]);
    expect(typed.at(-1)).toBe("right");
  });
});
