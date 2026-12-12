/**
 * #4015 PR 1 — the one head of every object screen (DS §12.13): the rules of its new parts. ContactRow (part 3): call · SMS · route,
 * e-mail never in the head; a document without a phone has no circles, a person gets «Добавить телефон». HeadSummary (part 4): the
 * sum once, the steps as a pair, one yellow on the screen, the button never repeats the sum.
 */
import { describe, expect, it } from "vitest";
import { contactPress, contactRowActions } from "../src/ui/contactRowRule";
import { headSummaryParts, stepWords } from "../src/ui/headSummaryRule";

const full = { phone: "+1 818 555 0187", email: "d@kim.us", addr: "4512 Ventura Canyon Ave, Sherman Oaks" };
const kinds = (r: { actions: { kind: string }[] }) => r.actions.map((a) => a.kind);

describe("ContactRow rule (DS §12.13 часть 3)", () => {
  it("#4259: a document: call · SMS · route whenever there is an address (all six object screens), never e-mail", () => {
    expect(kinds(contactRowActions(full, "ios", { kind: "document" }))).toEqual(["call", "sms", "map"]);
    expect(kinds(contactRowActions(full, "ios", { kind: "document", route: false }))).toEqual(["call", "sms"]);
    expect(kinds(contactRowActions({ ...full, addr: null }, "ios", { kind: "document" }))).toEqual(["call", "sms"]);
  });
  it("#4259 PR6 `mail`: no phone — the mail circle first, then the route; with a phone the mail stays in «⌄»", () => {
    expect(kinds(contactRowActions({ ...full, phone: null }, "ios", { kind: "person", mail: true }))).toEqual(["email", "map"]);
    expect(contactRowActions({ ...full, phone: null }, "ios", { kind: "person", mail: true }).addPhone).toBe(true);
    expect(kinds(contactRowActions(full, "ios", { kind: "person", mail: true }))).toEqual(["call", "sms", "map"]);
    expect(kinds(contactRowActions({ ...full, phone: null }, "ios", { kind: "person" }))).toEqual(["map"]);
  });
  it("a person: call · SMS · route, in that order", () => {
    expect(kinds(contactRowActions(full, "android", { kind: "person" }))).toEqual(["call", "sms", "map"]);
  });
  it("no phone: a document has no call/SMS circles (the route stays, #4259); a person gets «Добавить телефон»", () => {
    const none = { addr: full.addr };
    const d = contactRowActions(none, "ios", { kind: "document" });
    expect(kinds(d)).toEqual(["map"]);
    expect(d.addPhone).toBe(false);
    const p = contactRowActions(none, "ios", { kind: "person" });
    expect(kinds(p)).toEqual(["map"]);
    expect(p.addPhone).toBe(true);
  });
});

describe("HeadSummary rule (DS §12.13 часть 4)", () => {
  const step = { label: "Take payment", onPress: () => {}, testID: "x" };
  it("nothing to show — no card", () => {
    expect(headSummaryParts({}).shown).toBe(false);
  });
  it("#4093 п.б: the square alone (the document's «PDF» when no step is left) is still shown — never hidden with the steps", () => {
    expect(headSummaryParts({ square: true })).toMatchObject({ shown: true, steps: "none", plate: false });
    expect(headSummaryParts({ figure: "$772.36", square: true })).toMatchObject({ shown: true, plate: true, steps: "none" });
  });
  it("one step alone, a pair with a second", () => {
    expect(headSummaryParts({ main: step }).steps).toBe("one");
    expect(headSummaryParts({ main: step, second: step }).steps).toBe("pair");
    expect(headSummaryParts({ figure: "$1,840.00" })).toMatchObject({ shown: true, figure: true, steps: "none" });
    // #4015 PR 6 (design + crm review): the card only round the figure — a step alone (the technician on a job) stands without it
    expect(headSummaryParts({ figure: "$1,840.00", main: step }).plate).toBe(true);
    expect(headSummaryParts({ main: step }).plate).toBe(false);
  });
  it("one yellow: a filled button lower on the screen makes the head's main quiet", () => {
    expect(headSummaryParts({ main: step }).mainVariant).toBe("primary");
    expect(headSummaryParts({ main: step, filledBelow: true }).mainVariant).toBe("secondary");
  });
  it("#4015 PR 7б (the visit): an outline main is quiet; with a second the pair is two equals; alone — no pair to order", () => {
    expect(headSummaryParts({ main: { ...step, outline: true } })).toMatchObject({ mainVariant: "secondary", equal: false, plate: false });
    expect(headSummaryParts({ main: { ...step, outline: true }, second: step })).toMatchObject({ mainVariant: "secondary", equal: true, steps: "pair" });
    // the old cases stay: a plain main is filled and the pair is ordered (second left, main right)
    expect(headSummaryParts({ main: step, second: step })).toMatchObject({ mainVariant: "primary", equal: false });
  });
  it("#4015 PR 7б: a disabled step is still a step — the pair keeps its place (nothing jumps when it turns on)", () => {
    expect(headSummaryParts({ main: { ...step, disabled: true } })).toMatchObject({ shown: true, steps: "one", plate: false });
    expect(headSummaryParts({ main: { ...step, disabled: true }, second: step }).steps).toBe("pair");
  });
  it("the button never repeats the sum", () => {
    expect(stepWords("Take payment · $1,840.00")).toBe("Take payment");
    expect(stepWords("Принять оплату · $3,078")).toBe("Принять оплату");
    expect(stepWords("Send reminder")).toBe("Send reminder");
  });
});

describe("ContactRow: a press on a circle (#4015 PR 6)", () => {
  const a = { kind: "call", icon: "phone", url: "tel:5551234567", value: "(555) 123-4567" } as never;
  it("without onContact — the phone's own app (the invoice, the estimate as before)", () => {
    const opened: unknown[] = [];
    contactPress(a, (x) => opened.push(x));
    expect(opened).toEqual([a]);
  });
  it("with onContact — the screen takes it and nothing opens by itself (the job writes the call down)", () => {
    const opened: unknown[] = [], taken: unknown[] = [];
    contactPress(a, (x) => opened.push(x), (x) => taken.push(x));
    expect([opened, taken]).toEqual([[], [a]]);
  });
});

// #4114 п.2 (DS §12.13.0 ч.4): from 820 a step without the sum's card is not wider than a form; in the card — the card's width
describe("summaryPairMax (#4114)", () => {
  it("wide + no card → formMax 560; in the card or on the phone → the whole width", async () => {
    const { summaryPairMax } = await import("../src/ui/headSummaryRule");
    const { layout } = await import("@octo/design-tokens");
    expect(layout.formMax).toBe(560);
    expect(summaryPairMax({ wide: true, plate: false, formMax: layout.formMax })).toBe(560);
    expect(summaryPairMax({ wide: true, plate: true, formMax: layout.formMax })).toBeUndefined();
    expect(summaryPairMax({ wide: false, plate: false, formMax: layout.formMax })).toBeUndefined();
  });
  it("HeadSummary wraps its pair in that width (`<testID>-pair`)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../src/ui/headSummary.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/summaryPairMax\(\{ wide, plate: parts\.plate, formMax: layout\.formMax \}\)/);
    expect(src).toMatch(/testID=\{`\$\{testID\}-pair`\} style=\{pairMax \? \{ maxWidth: pairMax/);
  });
});
