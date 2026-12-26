/**
 * #5473 (re-review): a batch from the gallery in the cloud. A photo's op leaves `SEND_AFTER_MS` (6 s) after it was added, and the
 * batch's one «Вернуть» comes after the last photo — so the photos are all made first and added at once: however long the
 * making took, «Вернуть» still takes the whole batch back. StoreProvider with the real outbox timing; harness as
 * test/photoUploadStore.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
vi.mock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
const storage = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => storage.get(k) ?? null,
    setItem: async (k: string, v: string) => void storage.set(k, v),
    getAllKeys: async () => [...storage.keys()],
    multiRemove: async (ks: string[]) => ks.forEach((k) => storage.delete(k)),
    removeItem: async (k: string) => void storage.delete(k),
  },
}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
const auth = { ready: true, session: {}, company: { companyId: "c1", role: "owner", companyName: "Co" }, userId: "u1" };
vi.mock("@/cloud/auth", () => ({ useAuth: () => auth }));
const server = { loads: [] as ((db: unknown) => void)[], sends: [] as { k: string }[] };
vi.mock("@/cloud/repo", async (orig) => ({ ...(await orig<object>()), loadCompanyDB: () => new Promise((r) => server.loads.push(r)) }));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: (op: { k: string }) => (server.sends.push(op), new Promise(() => {})),
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));

import { render, settle, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { DB } from "../src/data/types";
import type { GuardedUndo } from "../src/data/undo";
import { addPicked } from "../src/features/photoPickBatch";

type Value = { db: DB; addPhoto: (v: string, k: "before", uri: string) => GuardedUndo; undoTogether: (u: GuardedUndo[]) => GuardedUndo };
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
});
afterEach(() => {
  root?.unmount();
  root = null;
});

describe("unit:photoPickUndo — «Вернуть» of a batch in the cloud (#5473)", () => {
  it("made for more than 6 s: «Вернуть» on the 4th second of the toast takes every photo back, none was sent", { timeout: 30_000 }, async () => {
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const seed = makeSeed();
    server.loads[0]!(seed);
    await settle();
    const visitId = seed.visits[0]!.id;
    const photos = () => valueOf(r).db.visits.find((v) => v.id === visitId)!.photos;
    const before = photos().length;
    // the screen's own handle, taken at the press: what is added through it must land on the data of that moment, not of the press
    const at = valueOf(r);

    const got = await addPicked(
      ["a", "b", "c"].map((uri) => ({ uri })),
      20,
      async (a) => {
        await wait(3500); // a slow phone: 10 s for the three
        if (a.uri === "b") valueOf(r).addPhoto(visitId, "before", "file:///meanwhile.jpg");
        return { uri: `file:///${a.uri}.jpg` };
      },
      (p) => ("uri" in p ? at.addPhoto(visitId, "before", p.uri) : false),
    );
    await settle();
    expect(photos().slice(before).map((p) => p.uri)).toEqual(["file:///meanwhile.jpg", "file:///a.jpg", "file:///b.jpg", "file:///c.jpg"]);

    await wait(4000);
    await settle();
    expect(valueOf(r).undoTogether(got.undos)()).toBe(true);
    await settle();
    // the batch went back; the one added meanwhile stayed, and only it may be sent
    expect(photos().slice(before).map((p) => p.uri)).toEqual(["file:///meanwhile.jpg"]);
    await wait(3000);
    expect(server.sends.filter((op) => op.k === "photo.add").map((op) => (op as { uri?: string }).uri)).toEqual(["file:///meanwhile.jpg"]);
  });
});
