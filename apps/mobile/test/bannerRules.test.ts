/**
 * `Banner` (DS Б9, §15.3; #957) — the rules behind the component (review of #1436): a change of the title is said ONCE on each
 * platform (iOS — an announcement; Android and the web — the live region; before, Android heard it twice), never on the first
 * show; the tone is said as a word before the title; the «✕» only on an info banner — at run time and in the props' type.
 */
import { describe, expect, it } from "vitest";
import { bannerLayout, closable, dismissible, sayChangeBy, spoken, titleChanged } from "../src/ui/bannerRules";
import type { BannerProps } from "../src/ui/banner";

describe("Banner: how a change is said", () => {
  it("iOS announces; Android and the web read the live region — one voice each, never two", () => {
    expect(sayChangeBy("ios")).toBe("announce");
    expect(sayChangeBy("android")).toBe("live"); // was «announce» too: TalkBack read it twice (live region + announcement)
    expect(sayChangeBy("web")).toBe("live");
  });
  it("only a changed title is said; the first show is not a change", () => {
    expect(titleChanged("Нет в прайсе: 24", "Нет в прайсе: 24")).toBe(false);
    expect(titleChanged("Нет в прайсе: 24", "Тестовые цены: 24")).toBe(true);
  });
  it("the tone's word comes first (rule 2: the tone is said, not only drawn)", () => {
    expect(spoken("Предупреждение", "Модуль не подключён")).toBe("Предупреждение. Модуль не подключён");
  });
});

describe("Banner: the «✕» only on info (§15.3)", () => {
  it("info with somewhere to close to — yes; info without, or any other tone — no", () => {
    expect(closable("info", () => {})).toBe(true);
    expect(closable("info", undefined)).toBe(false);
    for (const t of ["ok", "warn", "bad"] as const) expect(closable(t, () => {})).toBe(false);
  });
  it("the props' type forbids onClose on a warn banner (a mistake is caught by tsc, not silently dropped)", () => {
    const ok: BannerProps = { tone: "info", title: "x", onClose: () => {} };
    // @ts-expect-error — a warn banner cannot be closed
    const bad: BannerProps = { tone: "warn", title: "x", onClose: () => {} };
    expect([ok.tone, bad.tone]).toEqual(["info", "warn"]);
  });
});

describe("Banner: put away by a decision, the compact line (§15.3, #4028)", () => {
  it("only info and warn may be put away by a decision; ok goes by itself, bad stays until fixed", () => {
    expect(dismissible("info")).toBe(true);
    expect(dismissible("warn")).toBe(true);
    expect(dismissible("ok")).toBe(false);
    expect(dismissible("bad")).toBe(false);
  });
  it("the props' type: «Так задумано» on warn compiles, on bad does not; warn still has no «✕»", () => {
    const warn: BannerProps = { tone: "warn", title: "x", compact: true, dismiss: { label: "Так задумано", onPress: () => {} } };
    // @ts-expect-error — a bad banner is fixed, not put away
    const bad: BannerProps = { tone: "bad", title: "x", dismiss: { label: "Так задумано", onPress: () => {} } };
    expect([warn.tone, bad.tone]).toEqual(["warn", "bad"]);
  });
});

describe("Banner: two kinds — the full one and the row ~56 (#5562, founder 31.12, DS Б9)", () => {
  it("the full banner's words stand under the text; nothing to say — nothing under; no «✕» for a decision", () => {
    expect(bannerLayout({ compact: false, big: false, action: true, dismiss: true })).toEqual({ beside: false, under: ["action", "dismiss"], cross: false });
    expect(bannerLayout({ compact: false, big: true, action: true, dismiss: false })).toEqual({ beside: false, under: ["action"], cross: false });
    expect(bannerLayout({ compact: false, big: false, action: false, dismiss: false })).toEqual({ beside: false, under: [], cross: false });
  });
  it("the row: the one action is a button at the right — on every width, no «⋯», no «›»", () => {
    expect(bannerLayout({ compact: true, big: false, action: true, dismiss: false })).toEqual({ beside: true, under: [], cross: false });
  });
  it("the row with a decision: the button and the «✕» that is the decision (the canvas's «Не хватает downspout»)", () => {
    expect(bannerLayout({ compact: true, big: false, action: true, dismiss: true })).toEqual({ beside: true, under: [], cross: true });
    expect(bannerLayout({ compact: true, big: false, action: false, dismiss: true })).toEqual({ beside: false, under: [], cross: true });
  });
  it("the row at a bigger text: the button goes under the words, the «✕» stays", () => {
    expect(bannerLayout({ compact: true, big: true, action: true, dismiss: true })).toEqual({ beside: false, under: ["action"], cross: true });
    expect(bannerLayout({ compact: true, big: true, action: false, dismiss: false })).toEqual({ beside: false, under: [], cross: false });
  });
});
