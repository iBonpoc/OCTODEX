import { describe, expect, it, vi } from "vitest";

vi.mock("expo-crypto", async () => {
  const { createHash, randomBytes } = await import("node:crypto");
  return {
    getRandomBytes: (n: number) => new Uint8Array(randomBytes(n)),
    digestStringAsync: async (_a: string, s: string) => createHash("sha256").update(s).digest("hex"),
    CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  };
});
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));

import { createHash } from "node:crypto";
import { appleName, appleNonce, parseCallback, socialButtons, socialError } from "../src/cloud/socialAuth";
import { PENDING_LEGAL_KEY, PENDING_SOCIAL_TTL_MS, peekAgreement, rememberAgreement, rememberSocialAgreement } from "../src/features/legal";

// #1822, spec 52 §15.6
describe("socialButtons — С1", () => {
  it("Apple only on an iPhone / iPad build that has Apple's sheet; Google everywhere", () => {
    expect(socialButtons({ os: "ios", appleAvailable: true })).toEqual({ apple: true, google: true });
    expect(socialButtons({ os: "ios", appleAvailable: false })).toEqual({ apple: false, google: true }); // Expo Go, an old iOS
    expect(socialButtons({ os: "web", appleAvailable: true })).toEqual({ apple: false, google: true }); // no web secret yet (#3396)
    expect(socialButtons({ os: "android", appleAvailable: false })).toEqual({ apple: false, google: true });
  });
});

describe("appleNonce — С2", () => {
  it("Apple gets the sha256 of the raw nonce, Supabase the raw one; a new one each time", async () => {
    const a = await appleNonce();
    expect(a.raw).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hashed).toBe(createHash("sha256").update(a.raw).digest("hex"));
    expect((await appleNonce()).raw).not.toBe(a.raw);
  });
});

describe("parseCallback — С3", () => {
  it("a code (PKCE) in the query", () => {
    expect(parseCallback("gorix://auth/callback?code=abc-123")).toEqual({ code: "abc-123" });
    expect(parseCallback("https://gorix.expo.app/auth/callback?code=xyz")).toEqual({ code: "xyz" });
  });
  it("an error in the query or after # — its words; «Cancel» on Google's page — silence", () => {
    expect(parseCallback("gorix://auth/callback?error=server_error&error_description=Unable+to+exchange")).toEqual({ error: "Unable to exchange" });
    expect(parseCallback("https://gorix.expo.app/auth/callback#error=invalid_request")).toEqual({ error: "invalid_request" });
    expect(parseCallback("gorix://auth/callback?error=access_denied&error_description=denied")).toBeNull();
  });
  it("nothing usable — null (a closed window)", () => {
    expect(parseCallback(null)).toBeNull();
    expect(parseCallback("not a url")).toBeNull();
    expect(parseCallback("gorix://auth/callback")).toBeNull();
  });
});

describe("appleName — С4", () => {
  it("the name only when Apple sent it (the first sign-in); never an empty name over a kept one", () => {
    expect(appleName({ givenName: "Ana", familyName: "López" })).toBe("Ana López");
    expect(appleName({ givenName: " Ana ", familyName: null })).toBe("Ana");
    expect(appleName({ givenName: null, familyName: null })).toBeNull();
    expect(appleName(null)).toBeNull();
  });
});

describe("socialError — С3", () => {
  it("words of the app, never the provider's text", () => {
    expect(socialError("User is banned")).toBe("auth.err.blocked");
    expect(socialError("TypeError: Failed to fetch")).toBe("auth.err.network");
    expect(socialError("Provider is not enabled")).toBe("c1822.err.off");
    expect(socialError("Unsupported provider: provider is not enabled")).toBe("c1822.err.off");
    expect(socialError("Invalid id token")).toBe("c1822.err.failed"); // not «wrong code»
  });
});

// the tick for Apple / Google: the email is unknown before, so it counts only for a session of THAT way in, for 10 minutes
describe("rememberSocialAgreement — С6", () => {
  const kv = () => {
    const m = new Map<string, string>();
    return { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => void m.set(k, v), removeItem: async (k: string) => void m.delete(k), m };
  };
  const at = (ms: number) => new Date(ms).toISOString();
  it("a Google tick counts for an account with Google, signed in at or after the tick", async () => {
    const s = kv();
    const now = Date.now();
    await rememberSocialAgreement(s, "google", at(now));
    expect(await peekAgreement(s, "ana@gmail.com", now + 1000, { providers: ["google"], signedInAt: at(now + 500) })).not.toBeNull();
    // an account first made by email and linked to Google: its ways are [email, google]
    expect(await peekAgreement(s, "ana@gmail.com", now + 1000, { providers: ["email", "google"], signedInAt: at(now + 500) })).not.toBeNull();
  });
  it("not for another way in, not without the session's facts", async () => {
    const s = kv();
    const now = Date.now();
    await rememberSocialAgreement(s, "google", at(now));
    expect(await peekAgreement(s, "ana@gmail.com", now + 1000, { providers: ["apple"], signedInAt: at(now + 500) })).toBeNull();
    expect(await peekAgreement(s, "ana@gmail.com", now + 1000, { providers: ["email"], signedInAt: at(now + 500) })).toBeNull();
    expect(await peekAgreement(s, "ana@gmail.com", now + 1000)).toBeNull();
  });
  it("a session signed in BEFORE the tick (someone already in on this device) does not take it", async () => {
    const s = kv();
    const now = Date.now();
    await rememberSocialAgreement(s, "google", at(now));
    expect(await peekAgreement(s, "b@gmail.com", now + 1000, { providers: ["google"], signedInAt: at(now - 60_000) })).toBeNull();
  });
  it("only within its 10 minutes", async () => {
    const s = kv();
    const now = Date.now();
    const social = { providers: ["apple"], signedInAt: at(now + 1) };
    await rememberSocialAgreement(s, "apple", at(now));
    expect(await peekAgreement(s, "x@privaterelay.appleid.com", now + PENDING_SOCIAL_TTL_MS, social)).not.toBeNull();
    expect(await peekAgreement(s, "x@privaterelay.appleid.com", now + PENDING_SOCIAL_TTL_MS + 1, social)).toBeNull();
  });
  it("an email tick still needs its own email (unchanged)", async () => {
    const s = kv();
    await rememberAgreement(s, "a@a.test");
    expect(await peekAgreement(s, "a@a.test")).not.toBeNull();
    expect(await peekAgreement(s, "b@a.test", Date.now(), { providers: ["google"], signedInAt: at(Date.now()) })).toBeNull();
    expect(s.m.has(PENDING_LEGAL_KEY)).toBe(true);
  });
});
