import { describe, expect, it, vi } from "vitest";

vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));

import { createHash } from "node:crypto";
import { appleName, appleNonce, finishCallback, hasGoogleWindow, parseCallback, signInApple, signInGoogle, socialButtons, socialError, type AppleDeps, type GoogleDeps } from "../src/cloud/socialAuth";
import { randomBytes } from "node:crypto";
const nodeCrypto = { bytes: (n: number) => new Uint8Array(randomBytes(n)), sha256: async (x: string) => createHash("sha256").update(x).digest("hex") };
import { PENDING_LEGAL_KEY, PENDING_SOCIAL_TTL_MS, peekAgreement, rememberAgreement, rememberSocialAgreement } from "../src/features/legal";

// #1822, spec 52 §15.6
describe("socialButtons — С1", () => {
  it("Apple only on an iPhone / iPad build that has Apple's sheet; Google everywhere", () => {
    expect(socialButtons({ os: "ios", appleAvailable: true, googleWindow: true })).toEqual({ apple: true, google: true });
    expect(socialButtons({ os: "ios", appleAvailable: false, googleWindow: true })).toEqual({ apple: false, google: true }); // Expo Go, an old iOS
    expect(socialButtons({ os: "web", appleAvailable: true, googleWindow: false })).toEqual({ apple: false, google: true }); // no web secret yet (#3396)
    expect(socialButtons({ os: "android", appleAvailable: false, googleWindow: true })).toEqual({ apple: false, google: true });
    // a PR preview is not in Supabase's return list: Google would land on the main site — no button there
    expect(socialButtons({ os: "web", appleAvailable: false, googleWindow: false, host: "gorix--pr1822.expo.app" })).toEqual({ apple: false, google: false });
    expect(socialButtons({ os: "web", appleAvailable: false, googleWindow: false, host: "gorix.expo.app" }).google).toBe(true);
  });
});

describe("#5455: a phone's build without the system window", () => {
  it("no Google button there, never a tap that closes the app", () => {
    expect(socialButtons({ os: "ios", appleAvailable: false, googleWindow: false })).toEqual({ apple: false, google: false });
    expect(socialButtons({ os: "android", appleAvailable: false, googleWindow: false }).google).toBe(false);
  });
  it("asks for the native module by its name; none or a throw — no window", () => {
    expect(hasGoogleWindow((n) => (n === "ExpoWebBrowser" ? {} : null))).toBe(true);
    expect(hasGoogleWindow(() => null)).toBe(false);
    expect(hasGoogleWindow(() => { throw new Error("no module"); })).toBe(false);
  });
});

describe("appleNonce — С2", () => {
  it("Apple gets the sha256 of the raw nonce, Supabase the raw one; a new one each time", async () => {
    const a = await appleNonce(nodeCrypto);
    expect(a.raw).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hashed).toBe(createHash("sha256").update(a.raw).digest("hex"));
    expect((await appleNonce(nodeCrypto)).raw).not.toBe(a.raw);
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

// the flows with fake Apple / Google / Supabase: what goes where (С2, С3, С4)
describe("signInApple — С2, С4", () => {
  const deps = (o: Partial<AppleDeps> = {}) => {
    const calls: Record<string, unknown[]> = { sheet: [], signIn: [], saveName: [], sendCode: [] };
    const d: AppleDeps = {
      nonce: async () => ({ raw: "RAW", hashed: "HASHED" }),
      sheet: async (h) => (calls.sheet.push(h), { identityToken: "tok", fullName: { givenName: "Ana", familyName: "López" } }),
      signIn: async (t, n) => (calls.signIn.push([t, n]), { error: null, userId: "u1", keptName: null, email: "x@privaterelay.appleid.com" }),
      saveName: async (...a) => void calls.saveName.push(a),
      sendCode: async (c) => void calls.sendCode.push(c),
      ...o,
    };
    return { d, calls };
  };
  it("Apple gets the HASHED nonce, Supabase the RAW one; the first name is saved", async () => {
    const { d, calls } = deps();
    expect(await signInApple(d)).toBeNull();
    expect(calls.sheet).toEqual(["HASHED"]);
    expect(calls.signIn).toEqual([["tok", "RAW"]]);
    expect(calls.saveName).toEqual([["u1", "Ana López", "x@privaterelay.appleid.com"]]);
  });
  it("a closed sheet is silence; Supabase's refusal is its text; no name over a kept one", async () => {
    expect(await signInApple(deps({ sheet: async () => { throw Object.assign(new Error("x"), { code: "ERR_REQUEST_CANCELED" }); } }).d)).toBe("cancel");
    expect(await signInApple(deps({ signIn: async () => ({ error: "Invalid id token" }) }).d)).toBe("Invalid id token");
    const kept = deps({ signIn: async () => ({ error: null, userId: "u1", keptName: "Ana" }) });
    expect(await signInApple(kept.d)).toBeNull();
    expect(kept.calls.saveName).toEqual([]);
  });
});

describe("signInApple — #3395 the code to the server (spec 52 §15.9 С1)", () => {
  const base = (o: Partial<AppleDeps> = {}): { d: AppleDeps; sent: string[] } => {
    const sent: string[] = [];
    return {
      sent,
      d: {
        nonce: async () => ({ raw: "RAW", hashed: "HASHED" }),
        sheet: async () => ({ identityToken: "tok", authorizationCode: "c.0.abc" }),
        signIn: async () => ({ error: null, userId: "u1", keptName: "Ana" }),
        saveName: async () => {},
        sendCode: async (c) => void sent.push(c),
        ...o,
      },
    };
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  it("after a sign-in the one-time code goes to apple-token (the session first, then the code)", async () => {
    const order: string[] = [];
    const { d, sent } = base({ signIn: async () => (order.push("signIn"), { error: null, userId: "u1", keptName: "Ana" }) });
    const send = d.sendCode;
    d.sendCode = (c) => (order.push("send"), send(c));
    expect(await signInApple(d)).toBeNull();
    await tick();
    expect(sent).toEqual(["c.0.abc"]);
    expect(order).toEqual(["signIn", "send"]);
  });
  it("a failed sign-in or no code sends nothing; a failed send never breaks the sign-in", async () => {
    const refused = base({ signIn: async () => ({ error: "Invalid id token" }) });
    expect(await signInApple(refused.d)).toBe("Invalid id token");
    const none = base({ sheet: async () => ({ identityToken: "tok", authorizationCode: null }) });
    expect(await signInApple(none.d)).toBeNull();
    await tick();
    expect(refused.sent).toEqual([]);
    expect(none.sent).toEqual([]);
    expect(await signInApple(base({ sendCode: () => Promise.reject(new Error("offline")) }).d)).toBeNull();
    expect(await signInApple(base({ sendCode: () => { throw new Error("sync"); } }).d)).toBeNull();
    await tick();
  });
});

describe("signInGoogle / finishCallback — С3", () => {
  const deps = (o: Partial<GoogleDeps> = {}) => {
    const calls: Record<string, unknown[]> = { start: [], window: [], exchange: [] };
    const d: GoogleDeps = {
      web: false,
      origin: "",
      start: async (r, skip) => (calls.start.push([r, skip]), { url: "https://x.supabase.co/auth/v1/authorize?provider=google", error: null }),
      window: async (u, back) => (calls.window.push([u, back]), "gorix://auth/callback?code=c-1"),
      exchange: async (c) => (calls.exchange.push(c), null),
      ...o,
    };
    return { d, calls };
  };
  it("a phone: the window returns to gorix://auth/callback, its code is exchanged", async () => {
    const { d, calls } = deps();
    expect(await signInGoogle(d)).toBeNull();
    expect(calls.start).toEqual([["gorix://auth/callback", true]]);
    expect(calls.window[0]).toEqual(["https://x.supabase.co/auth/v1/authorize?provider=google", "gorix://auth/callback"]);
    expect(calls.exchange).toEqual(["c-1"]);
  });
  it("the site leaves for Google with its own /auth/callback", async () => {
    const { d, calls } = deps({ web: true, origin: "https://gorix.expo.app" });
    expect(await signInGoogle(d)).toBe("redirect");
    expect(calls.start).toEqual([["https://gorix.expo.app/auth/callback", false]]);
  });
  it("a closed window or «Cancel» on Google's page is silence; nothing is exchanged", async () => {
    const closed = deps({ window: async () => null });
    expect(await signInGoogle(closed.d)).toBe("cancel");
    const denied = deps({ window: async () => "gorix://auth/callback?error=access_denied&code=zz" });
    expect(await signInGoogle(denied.d)).toBe("cancel");
    expect([...closed.calls.exchange, ...denied.calls.exchange]).toEqual([]);
  });
  it("one code is exchanged once (Android: the window and the app's own link)", async () => {
    const seen: string[] = [];
    const ex = async (c: string) => (seen.push(c), null);
    expect(await finishCallback("gorix://auth/callback?code=once-1", ex)).toBeNull();
    expect(await finishCallback("gorix://auth/callback?code=once-1", ex)).toBe("cancel");
    expect(seen).toEqual(["once-1"]);
  });
});
