/**
 * `Banner` (DS Б9, §15.3; #957) — the rules behind the component (review of #1436): a change of the title is said ONCE on each
 * platform (iOS — an announcement; Android and the web — the live region; before, Android heard it twice), never on the first
 * show; the tone is said as a word before the title; the «✕» only on an info banner — at run time and in the props' type.
 */
import { describe, expect, it } from "vitest";
import { bannerLayout, closable, dismissible, sayChangeBy, spoken, titleChanged, titleGrows } from "../src/ui/bannerRules";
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
  it("the full banner: words under the text on the phone, at the right from 820; nothing to say — nothing under", () => {
    expect(bannerLayout({ compact: false, side: false, action: true, dismiss: true })).toEqual({ inline: ["action", "dismiss"], menu: [], under: true, rowAction: false, chevron: false });
    expect(bannerLayout({ compact: false, side: true, action: true, dismiss: true })).toEqual({ inline: ["action", "dismiss"], menu: [], under: false, rowAction: false, chevron: false });
    expect(bannerLayout({ compact: false, side: false, action: false, dismiss: false }).under).toBe(false);
  });
  it("compact on the phone: no word next to the title (it was cut to «Нет фото до н…», design review) — all in «⋯», the line is the action", () => {
    expect(bannerLayout({ compact: true, side: false, action: true, dismiss: true })).toEqual({ inline: [], menu: ["action", "dismiss"], under: false, rowAction: true, chevron: false });
    expect(bannerLayout({ compact: true, side: false, action: false, dismiss: true })).toEqual({ inline: [], menu: ["dismiss"], under: false, rowAction: false, chevron: false });
    expect(bannerLayout({ compact: true, side: false, action: false, dismiss: false })).toEqual({ inline: [], menu: [], under: false, rowAction: false, chevron: false });
  });
  it("compact from 820: both words right after the title", () => {
    expect(bannerLayout({ compact: true, side: true, action: true, dismiss: true })).toEqual({ inline: ["action", "dismiss"], menu: [], under: false, rowAction: false, chevron: false });
  });
  it("#4403 `wordsInMenu`: compact from 820 too — the words in «⋯», the line is the action (the title with its count is never cut)", () => {
    // the action alone: «›» instead of a «⋯» that would hold the very press of the line (design review: rule 33, rule 34)
    expect(bannerLayout({ compact: true, side: true, action: true, dismiss: false, wordsInMenu: true })).toEqual({ inline: [], menu: [], under: false, rowAction: true, chevron: true });
    expect(bannerLayout({ compact: true, side: false, action: true, dismiss: false, wordsInMenu: true }).chevron).toBe(true);
    // with a decision too: the words in «⋯», no «›»
    expect(bannerLayout({ compact: true, side: true, action: true, dismiss: true, wordsInMenu: true })).toEqual({ inline: [], menu: ["action", "dismiss"], under: false, rowAction: true, chevron: false });
    // only for the compact one: a full banner keeps its words at the right
    expect(bannerLayout({ compact: false, side: true, action: true, dismiss: false, wordsInMenu: true })).toEqual({ inline: ["action"], menu: [], under: false, rowAction: false, chevron: false });
  });
  it("#4403: the title takes the line unless a compact banner from 820 has words in it — «⋯» at the right end at every width", () => {
    expect(titleGrows({ compact: true, side: true, inline: 1 })).toBe(false);
    expect(titleGrows({ compact: true, side: true, inline: 0 })).toBe(true);
    expect(titleGrows({ compact: true, side: false, inline: 0 })).toBe(true);
    expect(titleGrows({ compact: false, side: true, inline: 1 })).toBe(true);
  });
});
