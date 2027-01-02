/**
 * unit:pairLayout — two side by side when they fit (founder 21.11.2026, #2350: «две кнопки в столбик — две кнопки в ряд… селекторы…
 * дата, время… в ряд, если помещаются»). The rule lives in src/ui (ButtonPair, FieldRow), not in each screen.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component, layout, space } from "@octo/design-tokens";
import { buttonNeed, buttonPairLayout, fieldRowLayout, halvesLayout, keptPairLayout, pairLabels, pairOrder, pairShell } from "../src/ui/pairLayout";

const PHONE = 390 - space[4] * 2; // the content of a 390 phone (the screen's gutters)

describe("unit:pairLayout — two buttons", () => {
  it("two short labels stand in a row on a phone of 390", () => {
    expect(buttonPairLayout([{ label: "Save", icon: true }, { label: "Delete", icon: true }], PHONE)).toBe("row");
    expect(buttonPairLayout([{ label: "Сохранить", icon: true }, { label: "Удалить", icon: true }], PHONE)).toBe("row");
  });
  it("not measured yet: the labels alone decide", () => {
    expect(buttonPairLayout([{ label: "Save" }, { label: "Not now" }])).toBe("row");
    expect(buttonPairLayout([{ label: "Save" }, { label: "Not now" }], 0)).toBe("row");
  });
  it("a label longer than pair.labelMax keeps the column at any width under layout.formMax (from it — by words, #2995)", () => {
    const long = "x".repeat(component.pair.labelMax + 1);
    expect(buttonPairLayout([{ label: "Save" }, { label: long }], layout.formMax - 1)).toBe("column");
    expect(buttonPairLayout([{ label: "x".repeat(component.pair.labelMax) }, { label: "Ok" }], layout.formMax - 1)).toBe("row");
    expect(buttonPairLayout([{ label: "Save" }, { label: long }], 2000)).toBe("words");
    // #4015 / DS §12.13.0 п.4: the summary's pair is the whole width on 820 too — halves, never «by words»
    expect(buttonPairLayout([{ label: "Напомнить" }, { label: "Принять оплату" }], 684, { fill: true })).toBe("row");
    expect(buttonPairLayout([{ label: "Напомнить" }, { label: "Принять оплату" }], 684)).toBe("words");
    expect(buttonPairLayout([{ label: "Напомнить" }], 684, { fill: true })).toBe("column");
  });
  it("one, three or none — never a pair", () => {
    expect(buttonPairLayout([{ label: "Save" }], PHONE)).toBe("column");
    expect(buttonPairLayout([{ label: "A" }, { label: "B" }, { label: "C" }], PHONE)).toBe("column");
    expect(buttonPairLayout([], PHONE)).toBe("column");
  });
  it("a narrow width: the label that no longer fits its half sends both to the column", () => {
    const b = [{ label: "Отправить SMS", icon: true }, { label: "Позже" }];
    const need = buttonNeed(b[0]!.label, true);
    expect(buttonPairLayout(b, need * 2 + space[2])).toBe("row");
    expect(buttonPairLayout(b, need * 2 + space[2] - 2)).toBe("column");
  });
  it("the need grows with the label and the icon", () => {
    expect(buttonNeed("Save", true)).toBeGreaterThan(buttonNeed("Save", false));
    expect(buttonNeed("Save and send", false)).toBeGreaterThan(buttonNeed("Save", false));
  });
});

describe("unit:pairLayout — two fields (a date and a time)", () => {
  it("a phone of 390 holds two fields in a row", () => {
    expect(fieldRowLayout(PHONE)).toBe("row");
  });
  it("narrower than two fields of pair.fieldMin — the column", () => {
    const edge = component.pair.fieldMin * 2 + space[2];
    expect(fieldRowLayout(edge)).toBe("row");
    expect(fieldRowLayout(edge - 1)).toBe("column");
    expect(fieldRowLayout(320 - space[4] * 2)).toBe("column");
  });
  it("one field is never a row; not measured — a row", () => {
    expect(fieldRowLayout(PHONE, 1)).toBe("column");
    expect(fieldRowLayout(undefined)).toBe("row");
  });
  it("three fields need three minimums", () => {
    expect(fieldRowLayout(component.pair.fieldMin * 3 + space[2] * 2, 3)).toBe("row");
    expect(fieldRowLayout(PHONE, 3)).toBe("column");
  });
});

describe("unit:pairLayout — the screens use the rule, not their own rows", () => {
  const src = (f: string) => readFileSync(join(__dirname, "..", "src", f), "utf8");
  it("ButtonPair and FieldRow ask pairLayout", () => {
    expect(src("ui/pairs.tsx")).toMatch(/buttonPairLayout\(/);
    expect(src("ui/pairs.tsx")).toMatch(/fieldRowLayout\(/);
  });
  it("the event form: the day and the start in one DateField row, save and remove a ButtonPair", () => {
    const ev = src("features/EventForm.tsx");
    expect(ev).toMatch(/<DateField[\s\S]*beside=/);
    expect(ev).toMatch(/<ButtonPair/);
  });
});

describe("a wide column: by words (#2995)", () => {
  it("from layout.formMax the pair — and a single button — stand by their words, not stretched", () => {
    expect(buttonPairLayout([{ label: "Напомнить про смету" }, { label: "Потерян?" }], 1144)).toBe("words");
    expect(buttonPairLayout([{ label: "Начать выезд" }, { label: "В пути" }], 1136)).toBe("words");
    expect(buttonPairLayout([{ label: "Выставить остаток $3,078.00", icon: true }], 1176)).toBe("words");
  });
  it("a phone keeps its halves or the column", () => {
    expect(buttonPairLayout([{ label: "Начать выезд" }, { label: "В пути" }], 342)).toBe("row");
    expect(buttonPairLayout([{ label: "Напомнить про смету" }, { label: "Потерян?" }], 342)).toBe("column");
  });
});

describe("unit:pairLayout — #3151 a pair does not jump under the finger", () => {
  it("before its width is measured the pair is not shown, takes no press and is hidden from VoiceOver/TalkBack", () => {
    expect(pairShell(0)).toEqual({ opacity: 0, pointerEvents: "none", hidden: true });
    expect(pairShell(undefined)).toEqual({ opacity: 0, pointerEvents: "none", hidden: true });
  });
  it("measured: shown and pressable, where it stays (the layout no longer changes on that width)", () => {
    expect(pairShell(358)).toEqual({ hidden: false });
    expect(pairShell(layout.formMax)).toEqual({ hidden: false });
    // the case of #3151: unmeasured → «row» by the labels, measured on 820 → «words»
    const two = [{ label: "Начать выезд", icon: true }, { label: "В пути", icon: true }];
    expect(buttonPairLayout(two, 0)).toBe("row");
    expect(buttonPairLayout(two, layout.formMax)).toBe("words");
  });
  it("ButtonPair itself takes the shell: touch, VoiceOver and the opacity all follow the measured width", () => {
    const p = readFileSync(join(__dirname, "..", "src", "ui", "pairs.tsx"), "utf8");
    expect(p).toMatch(/const shell = pairShell\(w\)/);
    expect(p).toMatch(/pointerEvents=\{shell\.pointerEvents\}/);
    expect(p).toMatch(/accessibilityElementsHidden=\{shell\.hidden\}/);
    expect(p).toMatch(/importantForAccessibility=\{shell\.hidden \? "no-hide-descendants"/);
    expect(p).toMatch(/opacity:\s*shell\.opacity/);
    // the web measures before the first paint (useLayoutEffect), so the site never shows the hidden pair
    expect(p).toMatch(/useLayoutEffect\(\(\) => \{\s*if \(Platform\.OS !== "web" \|\| w\) return;/);
    expect(p).toMatch(/ref=\{box\}/);
  });
});

describe("unit:pairLayout — #3647 the order in a pair (DS §7.3 «Порядок в паре», HIG «Alerts»; §7.4)", () => {
  it("in a row — halves or by words — the second on the left, the main on the right (as ActionBar)", () => {
    expect(pairOrder("row")).toEqual(["second", "main"]);
    expect(pairOrder("words")).toEqual(["second", "main"]);
  });
  it("in the column the main is on top", () => {
    expect(pairOrder("column")).toEqual(["main", "second"]);
  });
  it("two equals (both secondary — the estimate's 2 × 2, DS §8.2а) keep the reading order: main first", () => {
    expect(pairOrder("row", true)).toEqual(["main", "second"]);
    expect(pairOrder("words", true)).toEqual(["main", "second"]);
    const p = readFileSync(join(__dirname, "..", "src", "ui", "pairs.tsx"), "utf8");
    // #3780: said by the place (`equal`), not guessed from the variants — see the block below
    expect(p).toMatch(/equal = false/);
  });
  it("ButtonPair lays both row branches by pairOrder and keeps the round icon after them, at the row's end", () => {
    const p = readFileSync(join(__dirname, "..", "src", "ui", "pairs.tsx"), "utf8");
    const pair = p.slice(p.indexOf("export function ButtonPair"), p.indexOf("export function ButtonMenu"));
    expect(pair).toMatch(/const mainFirst = pairOrder\(how, equal && !!second\)\[0\] === "main"/);
    expect(pair).toMatch(/\{mainFirst \? byWords\.main : byWords\.second\}\s*\{mainFirst \? byWords\.second : byWords\.main\}\s*\{square\}/);
    expect(pair).toMatch(/\{mainFirst \? halves\.main : halves\.second\}\s*\{mainFirst \? halves\.second : halves\.main\}\s*\{square\}/);
  });
});

// #3780 (code-review #3666, design-review 02.12): «two equal» is said by the place, not guessed from the variants; the square ends a row
describe("ButtonPair: explicit `equal`, the square at a row's end (#3780)", () => {
  const f = readFileSync(join(__dirname, "..", "src", "ui", "pairs.tsx"), "utf8");
  it("no guess from the variants", () => expect(f).not.toMatch(/main\.variant \?\? "primary"\) === \(second\.variant/));
  it("`equal` is a prop of the pair", () => expect(f).toMatch(/equal = false/));
  it("in the column the square is not a line of its own", () => expect(f).not.toMatch(/second && square \? <View style=\{\{ alignSelf: "flex-start" \}\}>/));
  it("the places that were «equal» by their variants say it", () => {
    const read = (p: string) => readFileSync(join(__dirname, "..", "src", ...p.split("/")), "utf8");
    // #4102 п.3: the header's panel has one «⌃ Свернуть» at most (the long contacts panel) — no pair, nothing to make «equal»
    expect(read("ui/objectHeader.tsx")).not.toMatch(/second=\{p\.onEdit/);
    // #4892, #5571: the estimate's four ways to add are ONE `ButtonRow`, the quiet «＋ Позиция · Каталог» of a group stands by its words on the left — no pair
    expect(read("features/estimate/EstimateBuilder.tsx")).not.toMatch(/\n\s+equal\n/);
    expect(read("ui/nowCard.tsx")).toMatch(/equal=\{!!main\.outline && !!second\}/);
    // #5105: the visit's step is one button in the card's bar — no pair there
    expect(read("ui/headSummaryRule.ts")).toMatch(/equal: !!p\.main\?\.outline && steps === "pair"/);
    expect(read("ui/headSummary.tsx")).toMatch(/equal=\{parts\.equal\}/);
  });
});

// #4015 PR 5: a pair whose second changes with the place keeps one layout (the estimate's «Подписать здесь» ↔ «Смета»)
describe("pairLabels (#4015 PR 5)", () => {
  const sign = [{ label: "Напомнить" }, { label: "Смета" }];
  it("the second stands in for the longest of the place's seconds", () => {
    expect(pairLabels(sign, ["Подписать здесь", "Смета"])[1].label).toBe("Подписать здесь");
  });
  it("both sections — the same layout at 390 (a card's inner width)", () => {
    const doc = [{ label: "Напомнить" }, { label: "Подписать здесь" }];
    const opts = ["Подписать здесь", "Смета"];
    expect(buttonPairLayout(pairLabels(sign, opts), 326, { fill: true })).toBe(buttonPairLayout(pairLabels(doc, opts), 326, { fill: true }));
  });
  it("no other labels — as given", () => {
    expect(pairLabels(sign)).toEqual(sign);
  });
});

describe("unit:pairLayout — keepRow (#5372): by the width, never by the labels' length, never a column", () => {
  const long = [{ label: "Подписать договор", icon: true }, { label: "Отправить копию", icon: true }];
  it("the words fit their halves — a row with the icons, though longer than labelMax", () => {
    expect(keptPairLayout(long, 520)).toBe("row");
  });
  it("they do not — wrapped, still a row", () => {
    expect(keptPairLayout(long, 326)).toBe("wrap");
    expect(keptPairLayout(long, 256)).toBe("wrap");
  });
  it("a wide column — by their words (#2995); not measured yet — a row", () => {
    expect(keptPairLayout(long, 700)).toBe("words");
    expect(keptPairLayout(long, 0)).toBe("row");
  });
});

describe("unit:pairLayout — three ways in a row (#5374, `ButtonPair first`)", () => {
  const ways = (words: string[]) => words.map((label) => ({ label, icon: true }));
  it("a third of a 390 sheet does not hold a six-letter word with its icon — still a row, the icons go", () => {
    for (const w of [["Звонок", "Письмо", "SMS"], ["Llamar", "Correo", "SMS"]]) expect(keptPairLayout(ways(w), PHONE)).toBe("wrap");
  });
  it("where the thirds hold them — the icons stay", () => {
    expect(keptPairLayout(ways(["Звонок", "Письмо", "SMS"]), 440)).toBe("row");
  });
});

describe("unit:pairLayout — halves (#5562): a Banner's words, equal across the card", () => {
  const two = [{ label: "Оставить так" }, { label: "Поставить цены" }];
  it("a row on the phone and on a wide column alike — never «by words»", () => {
    expect(halvesLayout(two, 332)).toBe("row");
    expect(halvesLayout(two, 1144)).toBe("row");
  });
  it("a bigger system text — a column", () => {
    expect(halvesLayout(two, 332, component.buttonRow.twoRowsFromScale)).toBe("column");
  });
  it("a label longer than its half — two lines, still a row; one button — the column (full width)", () => {
    expect(halvesLayout([{ label: "Взять цену из каталога" }, { label: "Открыть работу" }], 319)).toBe("wrap");
    expect(halvesLayout([two[0]!], 319)).toBe("column");
  });
});

describe("unit:pairLayout — two buttons never in a column (#5562, founder 31.12)", () => {
  it("`ButtonPair` keeps the row for every pair; the column is only for a large system text", () => {
    const src = readFileSync(join(__dirname, "..", "src", "ui", "pairs.tsx"), "utf8");
    expect(src).toMatch(/const kept = second && \(keepRow \|\| third \|\| scale < component\.buttonRow\.twoRowsFromScale\) \? keptPairLayout\(labels, room\) : null;/);
  });
  it("long words take two lines, not a column", () => {
    const two = [{ label: "x".repeat(component.pair.labelMax + 10) }, { label: "Ok" }];
    expect(keptPairLayout(two, 320)).toBe("wrap");
  });
});
