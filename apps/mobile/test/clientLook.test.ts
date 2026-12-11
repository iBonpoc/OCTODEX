import { beforeEach, describe, expect, it, vi } from "vitest";

// #3124 В1: the card's look is a device setting — «Обычный» by default and on any read error, «Линия работы» only when stored
const store = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (k: string) => store.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => void store.set(k, v)),
  },
}));

import { CLIENT_LOOK_KEY, DEFAULT_LOOK, parseClientLook, setClientLook, __resetClientLook } from "@/features/client/clientLook";

describe("clientLook (#3124 В1)", () => {
  beforeEach(() => {
    store.clear();
    __resetClientLook();
  });

  it("«Обычный» is the default; only the stored word «line» turns the line on", () => {
    expect(DEFAULT_LOOK).toBe("plain");
    expect(parseClientLook(null)).toBe("plain");
    expect(parseClientLook("line")).toBe("line");
    expect(parseClientLook("garbage")).toBe("plain");
    expect(parseClientLook("")).toBe("plain");
  });

  it("switching writes one key on the device (not company data, not the sync queue)", async () => {
    setClientLook("line");
    await Promise.resolve();
    expect(store.get(CLIENT_LOOK_KEY)).toBe("line");
    expect([...store.keys()]).toEqual(["octo.client.look.v1"]);
    setClientLook("plain");
    await Promise.resolve();
    expect(store.get(CLIENT_LOOK_KEY)).toBe("plain");
  });
});

describe("lookItems (#3124 В1: «⋯ → Вид»; одним пунктом — DS Б0 menuMaxItems)", () => {
  it("one item of its own group, ticked while the line look is on, testID by the screen", async () => {
    const { lookItems } = await import("@/features/client/clientLook");
    expect(lookItems("line", (k) => k, "job").map((i) => [i.key, i.label, i.selected, i.group, i.testID])).toEqual([["look.toggle", "line.look.line", true, true, "job-look-line"]]);
    expect(lookItems("plain", (k) => k, "client").map((i) => [i.selected, i.testID])).toEqual([[false, "client-look-line"]]);
  });
  it("a press turns the line look on and off", async () => {
    const { lookAfterToggle } = await import("@/features/client/clientLook");
    expect(lookAfterToggle("plain")).toBe("line");
    expect(lookAfterToggle("line")).toBe("plain");
  });
});
