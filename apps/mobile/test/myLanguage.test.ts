/**
 * #4901: my language (the app's) is known to the company — the op writes only `locale` of my own row in public.users (the column
 * grant and `users_update` are the lock; T4901 in core_rls.sql), only en / es / ru; the team load reads it back (`memberLanguage`).
 */
import { describe, expect, it, vi } from "vitest";

const calls: { table: string; patch?: unknown; eq?: [string, unknown] }[] = [];
vi.mock("@/cloud/client", () => ({
  supabase: {
    from: (table: string) => {
      const c: { table: string; patch?: unknown; eq?: [string, unknown] } = { table };
      calls.push(c);
      return {
        update: (patch: unknown) => {
          c.patch = patch;
          return { eq: (col: string, v: unknown) => ((c.eq = [col, v]), Promise.resolve({ error: null })) };
        },
      };
    },
  },
}));

describe("unit:myLanguage — the op and the read", () => {
  it("me.locale updates locale of my own row only", async () => {
    const { applyOp } = await vi.importActual<typeof import("../src/cloud/ops")>("../src/cloud/ops");
    calls.length = 0;
    await applyOp({ k: "me.locale", locale: "es" }, "co-1", "u-1");
    expect(calls).toEqual([{ table: "users", patch: { locale: "es" }, eq: ["id", "u-1"] }]);
  });
  it("a language the base does not take is never sent", async () => {
    const { applyOp } = await vi.importActual<typeof import("../src/cloud/ops")>("../src/cloud/ops");
    calls.length = 0;
    await applyOp({ k: "me.locale", locale: "fr" as never }, "co-1", "u-1");
    expect(calls).toEqual([]);
  });
  it("memberLanguage: en / es / ru as they are, anything else — unknown", async () => {
    const { memberLanguage } = await vi.importActual<typeof import("../src/cloud/repo")>("../src/cloud/repo");
    expect(["en", "es", "ru"].map(memberLanguage)).toEqual(["en", "es", "ru"]);
    expect([null, undefined, "fr", "", 5].map(memberLanguage)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

import { languageStep } from "../src/features/myLanguageRule";
describe("unit:myLanguage — when the phone writes it (code review: no ping-pong, no loop after a refusal)", () => {
  it("my row not loaded — nothing; the server has it — only remember; another — write", () => {
    expect(languageStep({}, undefined, "es", undefined)).toBe("none");
    expect(languageStep({}, "u1", "es", "es")).toBe("remember");
    expect(languageStep({}, "u1", "es", "en")).toBe("write");
  });
  it("sent once from this device — never again for the same language, whatever the server says (another device, a refusal)", () => {
    expect(languageStep({ u1: "es" }, "u1", "es", "ru")).toBe("none");
    expect(languageStep({ u1: "es" }, "u1", "es", "en")).toBe("none");
  });
  it("the language changed on this device — written again; another person on the same device is their own", () => {
    expect(languageStep({ u1: "es" }, "u1", "ru", "es")).toBe("write");
    expect(languageStep({ u1: "es" }, "u2", "es", "en")).toBe("write");
  });
});
