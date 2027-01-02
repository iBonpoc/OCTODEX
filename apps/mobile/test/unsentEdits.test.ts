// #5381: a sent estimate edited and left without «Готово» — said on its card, on the lead's and in the editor; and the client's page
// «being updated» offers no PDF (the owner's look at it printed the edits nobody sent)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { markEditorOpen, onDraftsWritten, type EstimateDraft } from "../src/features/estimateDraft";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";
import { newDoc } from "../src/features/estimateDoc";
import { clientHolds, savedOnPhone, unsentEdits } from "../src/features/estimate/unsentRule";
import { awaitChoice } from "../src/features/estimate/editSession";
import type { DB, Role } from "../src/data/types";
import { portalHasPdf } from "../src/features/estimatePdf";

const NOW = Date.parse("2026-12-25T20:00:00Z");
const TODAY = "2026-12-25";
const draft = (id: string): EstimateDraft => ({ ctx: `edit|${id}`, at: "2026-12-25T19:00:00Z", estimateId: id, title: "Edited", doc: newDoc(null), checkPrice: [] });
const sent = { id: "e1", status: "sent" as const, sentAt: "2026-12-24T19:00:00Z" };

describe("the edits nobody sent", () => {
  it("a sent estimate with edits on the phone: the client can still sign at the old price", () => {
    expect(unsentEdits([draft("e1")], sent, NOW, TODAY)?.kind).toBe("canSign");
    expect(unsentEdits([draft("e1")], { ...sent, validUntil: TODAY }, NOW, TODAY)?.kind).toBe("canSign");
  });
  it("no edits, or another estimate's — nothing", () => {
    expect(unsentEdits([], sent, NOW, TODAY)).toBeUndefined();
    expect(unsentEdits([draft("e2")], sent, NOW, TODAY)).toBeUndefined();
  });
  it("never says «can sign» when he cannot: the link revoked, past its day, back in draft, signed already", () => {
    expect(clientHolds({ ...sent, linkRevokedAt: "2026-12-25T00:00:00Z" }, TODAY)).toBe("notSent");
    expect(clientHolds({ ...sent, validUntil: "2026-12-24" }, TODAY)).toBe("notSent");
    expect(clientHolds({ ...sent, status: "draft", lastSentAt: sent.sentAt }, TODAY)).toBe("notSent");
    expect(clientHolds({ ...sent, status: "awaiting_countersign" }, TODAY)).toBe("signed");
  });
  it("signed at the old price while the edits wait: they are not lost from sight", () => {
    expect(unsentEdits([draft("e1")], { ...sent, status: "approved" }, NOW, TODAY)?.kind).toBe("signed");
  });
  it("an estimate that never went out, a declined one — nothing", () => {
    expect(unsentEdits([draft("e1")], { id: "e1", status: "draft" }, NOW, TODAY)).toBeUndefined();
    expect(unsentEdits([draft("e1")], { ...sent, status: "declined" }, NOW, TODAY)).toBeUndefined();
  });
  it("an old edit is still there: a live estimate's edits have no age", () => {
    expect(unsentEdits([{ ...draft("e1"), at: "2026-09-01T00:00:00Z" }], sent, NOW, TODAY)?.kind).toBe("canSign");
  });
});

describe("the editor's state line", () => {
  it("edits: «на телефоне», never the hour of the last save; the phone refused them — neither", () => {
    expect(savedOnPhone({ dirty: true, keptAside: false, writeFailed: false })).toBe("phone");
    expect(savedOnPhone({ dirty: true, keptAside: false, writeFailed: true })).toBe("none");
  });
  it("no edits, or the estimate shown as saved — its own hour", () => {
    expect(savedOnPhone({ dirty: false, keptAside: false, writeFailed: false })).toBe("saved");
    expect(savedOnPhone({ dirty: true, keptAside: true, writeFailed: false })).toBe("saved");
  });
});

it("the cards read the drafts again once the editor has closed", async () => {
  let n = 0;
  const off = onDraftsWritten(() => void (n += 1));
  const close = markEditorOpen();
  expect(n).toBe(0);
  close();
  await new Promise((r) => setTimeout(r, 5));
  expect(n).toBe(1);
  off();
});

it.each([ru, en, es])("the editor's words name «Готово» as the button says", (d) => {
  expect(d["uns5381.until"]).toContain(`«${d["proto.est.done"]}»`);
});

describe("«Сохранить и снять подпись» of an estimate the client signed", () => {
  const members = (role: Role) => ({ members: [{ id: "m1", name: "M", roles: [role] }] }) as unknown as Pick<DB, "members">;
  it("only who may take the signature off (the server refuses the others)", () => {
    expect(awaitChoice(members("director"), "m1", "director")).toEqual({ unsign: true, text: "k1.awaitText" });
    for (const r of ["sales", "tech"] as const) {
      expect(awaitChoice(members(r), "m1", r)).toEqual({ unsign: false, text: "k1.signedText" });
      // the demo: the person is the director, the app shows another role
      expect(awaitChoice(members("director"), "m1", r).unsign).toBe(false);
    }
  });
  it("both questions ask it", () => {
    const src = readFileSync(join(__dirname, "../src/features/estimate/EstimateBuilder.tsx"), "utf8");
    expect(src.match(/may\.unsign \? \[\{ key: "save"/g)?.length).toBe(2);
    expect(src.match(/label: t\("k1\.saveUnsign"\)/g)?.length).toBe(2);
  });
});

describe("the PDF of the client's page", () => {
  it("none while the estimate is being updated", () => {
    expect(portalHasPdf("draft")).toBe(false);
    for (const s of ["sent", "viewed", "awaiting_countersign", "approved"]) expect(portalHasPdf(s)).toBe(true);
  });
  it("the page asks this rule", () => {
    expect(readFileSync(join(__dirname, "../src/app/p/[token].tsx"), "utf8")).toMatch(/view \|\| !portalHasPdf\(data\.status\) \? null/);
  });
});
