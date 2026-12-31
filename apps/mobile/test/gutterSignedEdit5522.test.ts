/**
 * #5522 (stage 0, §1, §5 and §6): «Изменить» of a signed drawing — who may press it, the words of the change, the draft on this phone.
 * С11, С12: a technician without prices and a salesman of another's deal have none. С19: a closed or cancelled job — none, a completed one — yes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
const disk = vi.hoisted(() => ({ m: new Map<string, string>(), broken: false }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => { if (disk.broken) throw new Error("disk"); return disk.m.get(k) ?? null; },
    setItem: async (k: string, v: string) => void disk.m.set(k, v),
    removeItem: async (k: string) => void disk.m.delete(k),
  },
}));
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import type { DB, Estimate, Job, Role } from "../src/data/types";
import { isDeviceKey } from "../src/features/deleteAccount";
import { tFor } from "../src/i18n/translate";
import type { Drawing } from "../src/modules/gutters/geometry";
import { cleanEdits, draftsOfJob, editOver, editsKey, loadEdits, saveEdits, signedEditTitle, signedEditWay, withEdit, withoutEdit } from "../src/modules/gutters/signedEdit";
import { gutterSignedChange } from "../src/modules/gutters/signedChange";
import { agree, house, less, NINE, world } from "./support/signedHouse";

const t = tFor("ru");
const as = (o: { e?: Partial<Estimate>; j?: Partial<Job> | null; me?: string } = {}): DB => {
  const db = world();
  return { ...db, ...(o.me ? { me: o.me } : {}), estimates: db.estimates.map((e) => ({ ...e, createdBy: "boss", leadId: undefined, ...o.e })), jobs: o.j === null ? [] : db.jobs.map((j) => ({ ...j, ...o.j })) };
};
const how = (db: DB, role: Role) => signedEditWay(db, role, "m");
const visit = (db: DB): DB => ({ ...db, visits: [{ ...db.visits[0]!, id: "v", jobId: "J", techId: db.me, assigneeIds: [db.me!], start: new Date().toISOString(), closed: false }] as DB["visits"] });

describe("unit:gutterSignedEdit — «Изменить»", () => {
  it("the office and the owner: a change order of the job; a draft estimate — drawn as always", () => {
    for (const r of ["director", "dispatcher"] as const) expect(how(as(), r)).toEqual({ how: "change", estimateId: "E", jobId: "J" });
    expect(how(as({ e: { status: "draft" } }), "director")).toEqual({ how: "free" });
    expect(signedEditWay(as(), "director", "another")).toEqual({ how: "free" });
  });
  it("sent — the usual update; signed by the client alone — the estimate is opened again", () => {
    expect(how(as({ e: { status: "sent" }, j: null }), "director")).toEqual({ how: "resend", estimateId: "E" });
    expect(how(as({ e: { status: "awaiting_countersign" }, j: null }), "director")).toEqual({ how: "reopen", estimateId: "E" });
    expect(how(as({ e: { status: "awaiting_countersign", createdBy: "t" }, j: null, me: "t" }), "tech")).toEqual({ how: "none", why: "office" });
  });
  it("С19: a closed or a cancelled job — none; a completed one — yes; the job is not on this phone — told so", () => {
    expect(how(as({ j: { closed: true } }), "director")).toEqual({ how: "none", why: "closed" });
    expect(how(as({ j: { cancelledAt: "2026-12-29T00:00:00Z" } }), "director")).toEqual({ how: "none", why: "closed" });
    expect(how(as({ j: { status: "done" } }), "director").how).toBe("change");
    expect(how(as({ j: null }), "director")).toEqual({ how: "none", why: "unknown" });
  });
  it("С11: a technician — «Изменить может офис»; his own estimate on his own visit — he may", () => {
    expect(how(visit(as({ me: "t" })), "tech")).toEqual({ how: "none", why: "office" });
    expect(how(visit(as({ me: "t", e: { createdBy: "t" } })), "tech").how).toBe("change");
    expect(how({ ...as({ me: "t", e: { createdBy: "t" } }), visits: [] }, "tech")).toEqual({ how: "none", why: "office" });
  });
  it("С12: a salesman — his own deal alone", () => {
    expect(how(as({ me: "s", e: { createdBy: "s" } }), "sales").how).toBe("change");
    expect(how(as({ me: "s" }), "sales")).toEqual({ how: "none", why: "office" });
    expect(how(as({ me: "s", e: { createdBy: "s", moneyHidden: true } }), "sales")).toEqual({ how: "none", why: "office" });
  });
});

describe("unit:gutterSignedEdit — the words", () => {
  const plus: Drawing = { ...NINE, downspouts: [...NINE.downspouts, { ...NINE.downspouts[0]!, id: "n", atIn: 300 }] };
  const longer: Drawing = { ...NINE, runs: NINE.runs.map((r) => (r.id === "r1" ? { ...r, b: [600, 600] } : r)) };
  it.each([
    ["one off", less(NINE, "d2"), "Убрать D3"],
    ["three off", less(NINE, "d2", "d3", "d8"), "Убрать D3, D4, D9"],
    ["four off", less(NINE, "d2", "d3", "d4", "d8"), "Изменить заказ"],
    ["one on", plus, "Добавить D10"],
    ["one off, one on", less(plus, "d2"), "Изменить заказ"],
    ["longer", longer, "Изменить Gutter 2"],
    ["a gutter with its downspout", { runs: NINE.runs.filter((r) => r.id !== "r1"), downspouts: NINE.downspouts.filter((x) => x.runId !== "r1") }, "Убрать Gutter 2"],
  ] as [string, Drawing, string][])("%s", (_, now, said) => expect(signedEditTitle(t, NINE, now)).toBe(said));
});

describe("unit:gutterSignedEdit — the draft on this phone", () => {
  const at = "2026-12-30T12:00:00Z", key = editsKey(true, "co", "me")!;
  beforeEach(() => { disk.m.clear(); disk.broken = false; });
  it("a key per person and company, wiped with the account; not known yet — none", () => {
    expect([editsKey(true, "co", null), editsKey(false)]).toEqual([null, "octo.mod.gutters.signedEdits.v1.demo"]);
    expect(isDeviceKey(key)).toBe(true);
    expect(editsKey(true, "co", "other")).not.toBe(key);
  });
  it("the job's row says what is left as a draft: over the drawing of now; agreed meanwhile, or another job's — no row", () => {
    const [d] = withEdit([], "m", NINE, less(NINE, "d3"), at);
    expect(draftsOfJob(world(), "J", [d!], t)).toEqual([{ measurementId: "m", what: "Убрать D4" }]);
    expect(draftsOfJob({ ...world(), jobs: [] }, "J", [d!], t)).toEqual([]);
    expect(draftsOfJob(world(), "J", [{ ...d!, measurementId: "other" }], t)).toEqual([]);
    const db = world();
    expect(draftsOfJob(agree(db, gutterSignedChange(db, "J", [{ measurementId: "m", before: NINE, now: less(NINE, "d3") }])!), "J", [d!], t)).toEqual([]);
  });
  it("kept over a reload, and it counts the same money; put back as it was — no draft", async () => {
    await saveEdits(key, (l) => withEdit(l, "m", NINE, less(NINE, "d3"), at));
    const [d] = await loadEdits(key), over = editOver(d!, NINE)!;
    expect(gutterSignedChange(world(), "J", [{ measurementId: "m", ...over }])).toMatchObject({ amountCents: -14800 });
    await saveEdits(key, (l) => withEdit(l, "m", NINE, NINE, at));
    expect(disk.m.has(key)).toBe(false);
  });
  it("two saves at once — both are there; one drawing's draft does not touch another's", async () => {
    await Promise.all([saveEdits(key, (l) => withEdit(l, "m", NINE, less(NINE, "d3"), at)), saveEdits(key, (l) => withEdit(l, "m2", NINE, less(NINE, "d5"), at))]);
    expect((await loadEdits(key)).map((x) => x.measurementId)).toEqual(["m", "m2"]);
    await saveEdits(key, (l) => withoutEdit(l, "m"));
    expect((await loadEdits(key)).map((x) => x.measurementId)).toEqual(["m2"]);
  });
  it("the phone's storage fails — said (false), what was there is not written over", async () => {
    await saveEdits(key, (l) => withEdit(l, "m", NINE, less(NINE, "d3"), at));
    disk.broken = true;
    expect(await saveEdits(key, () => [])).toBe(false);
    disk.broken = false;
    expect(await loadEdits(key)).toHaveLength(1);
  });
  it("a broken one is dropped alone", () => {
    const good = withEdit([], "m", NINE, less(NINE, "d3"), at)[0]!;
    expect(cleanEdits(JSON.stringify([good, null, { measurementId: "x" }, { ...good, now: [{ id: 1 }] }]))).toEqual([good]);
    for (const bad of [null, "", "{", "{}", "3"]) expect(cleanEdits(bad)).toEqual([]);
  });
  it("С16: another change was agreed meanwhile — it stays, only his own is laid over; done already — nothing left", () => {
    const d = withEdit([], "m", NINE, less(NINE, "d3"), at)[0]!, now = less(NINE, "d5"), over = editOver(d, now)!;
    expect(over.before).toBe(now);
    expect(over.now.downspouts.map((x) => x.id)).toEqual(["d0", "d1", "d2", "d4", "d6", "d7", "d8"]);
    expect(editOver(d, less(NINE, "d3"))).toBeNull();
  });
  it("what he changed is his, what he did not touch is as it is now; put on a gutter that is gone — not laid", () => {
    const mine: Drawing = { ...NINE, downspouts: [...NINE.downspouts.map((x) => (x.id === "d1" ? { ...x, atIn: 100 } : x)), { ...NINE.downspouts[0]!, id: "n", atIn: 300 }] };
    const now: Drawing = { ...NINE, downspouts: NINE.downspouts.map((x) => (x.id === "d2" ? { ...x, atIn: 200 } : x)) };
    const over = editOver(withEdit([], "m", NINE, mine, at)[0]!, now)!, at_ = (id: string) => over.now.downspouts.find((x) => x.id === id)?.atIn;
    expect([at_("d1"), at_("d2"), at_("n")]).toEqual([100, 200, 300]);
    const gone: Drawing = { runs: now.runs.filter((r) => r.id !== "r0"), downspouts: now.downspouts.filter((x) => x.runId !== "r0") };
    expect(editOver(withEdit([], "m", NINE, mine, at)[0]!, gone)!.now.downspouts.some((x) => x.id === "n")).toBe(false);
  });
  it("house() is the same drawing for the store and back", () => expect(editOver(withEdit([], "m", NINE, less(NINE, "d3"), at)[0]!, house())!.now.downspouts).toHaveLength(8));
});
