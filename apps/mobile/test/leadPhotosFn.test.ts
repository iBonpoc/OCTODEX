/** #5633, spec 94 §4.3: the photos of a request are copied from known places only, counted as they come, and told by their bytes. Invented hosts and links. */
import { describe, expect, it } from "vitest";
import { PHOTO_MAX, RUN_MS, copyPhotos, kindOf, photoUrl, type Claimed, type PhotoDeps } from "../../../supabase/functions/lead-intake/photos";

const bytes = (...head: (number | string)[]) => {
  const b = head.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x]));
  return new Uint8Array([...b, ...Array(64).fill(1)]);
};
const JPG = bytes(0xff, 0xd8, 0xff, 0xe0);
const OK = "https://cdn.thumbtack.com/1.jpg?sig=SECRET";

function kit(urls: string[], net: (url: string) => Response | Promise<Response>, over: Partial<PhotoDeps> = {}) {
  const asked: string[] = [], up: string[] = [], failed: string[] = [], logs: string[] = [], removed: string[] = [];
  const queue: Claimed[] = urls.map((url, i) => ({ id: `p${i}`, try: 1, url }));
  let t = 0;
  const d: PhotoDeps = {
    claim: async () => queue.shift() ?? null,
    path: async (id, _n, mime) => `co/${id}.${mime.slice(6)}`,
    upload: async (path) => (up.push(path), true),
    stored: async () => true,
    failed: async (id, _n, reason, again) => void failed.push(`${id} ${reason} ${again}`),
    remove: async (p) => void removed.push(p),
    fetch: async (url, init) => {
      asked.push(url);
      expect(Object.keys(init).sort()).toEqual(["redirect", "signal"]);
      expect(init.redirect).toBe("manual");
      return net(url);
    },
    timeout: (ms) => AbortSignal.timeout(ms), now: () => t, log: (m) => logs.push(m), ...over,
  };
  return { d, asked, up, failed, logs, removed, queue, clock: (x: number) => (t = x) };
}
const sentOn = (to: string, status = 302) => new Response(null, { status, headers: { location: to } });

describe("С4: only the places we know", () => {
  it.each(["http://cdn.thumbtack.com/1", "https://169.254.169.254/latest/meta-data", "https://[::1]/", "https://localhost/", "https://thumbtack.com.evil.test/1", "https://evilthumbtack.com/1", "https://user:pass@cdn.thumbtack.com/1", "https://cdn.thumbtack.com:8443/1",
    "https://cdn.thumbtack.com./1", "https://evil.test/https://cdn.thumbtack.com/1", "https://evil.test\\@cdn.thumbtack.com/1", "https://evil.test#.thumbtack.com", "file:///etc/passwd", "javascript:alert(1)", "", "//cdn.thumbtack.com/1", "https://.thumbtack.com/"])("refused, nothing is asked: %s", async (url) => {
    const k = kit([url], () => new Response(JPG));
    await copyPhotos("e", k.d);
    expect([k.asked, k.up, k.failed]).toEqual([[], [], ["p0 host false"]]);
  });
  it("allowed: the site and what is under it", () => {
    for (const u of ["https://thumbtack.com/a", "https://production-next-images-cdn.thumbtack.com/i/1.jpeg", "https://CDN.Thumbtack.com/1", "https://cdn.thumbtack.com:443/1"]) expect(photoUrl(u)).not.toBeNull();
  });
  it("sent on: each address is looked at, two turns at most", async () => {
    const out = kit([OK], () => sentOn("https://169.254.169.254/latest"));
    await copyPhotos("e", out.d);
    expect([out.asked.length, out.failed]).toEqual([1, ["p0 host false"]]);
    const fine = kit([OK], (u) => (u === OK ? sentOn("/2.jpg") : new Response(JPG)));
    await copyPhotos("e", fine.d);
    expect([fine.asked[1], fine.up]).toEqual(["https://cdn.thumbtack.com/2.jpg", ["co/p0.jpeg"]]);
    const round = kit([OK], () => sentOn(OK));
    await copyPhotos("e", round.d);
    expect([round.asked.length, round.failed]).toEqual([3, ["p0 http false"]]);
  });
  it("the log names a refused host, and nothing else of any address", async () => {
    const k = kit(["https://photos.y.test/maria/1.jpg?sig=SECRET", OK, OK], (() => { let n = 0; return () => { if (n++) throw new Error(`fetch failed ${OK}`); return sentOn("https://z.test/SECRET"); }; })());
    await copyPhotos("e", k.d);
    expect(k.logs.join("\n")).toMatch(/not allowed: photos\.y\.test/);
    expect(k.logs.join("\n")).toMatch(/not allowed: z\.test/);
    expect(k.logs.join("\n")).not.toMatch(/maria|SECRET|jpg/);
  });
});

describe("С5: what comes is counted and looked at", () => {
  it("by the first bytes, whatever it is called", async () => {
    expect([JPG, bytes(0x89, "PNG\r\n\u001a\n"), bytes("RIFF", 1, 1, 1, 1, "WEBP"), bytes(0, 0, 0, 24, "ftypheic")].map(kindOf)).toEqual(["image/jpeg", "image/png", "image/webp", "image/heic"]);
    for (const b of [bytes("<html><script>"), bytes("<svg xmlns"), bytes("GIF89a"), bytes("%PDF-1.7"), new Uint8Array([0xff, 0xd8, 0xff]), new Uint8Array()]) expect(kindOf(b)).toBeNull();
    const k = kit([OK], () => new Response("<html><script>alert(1)</script></html>", { headers: { "content-type": "image/jpeg" } }));
    await copyPhotos("e", k.d);
    expect([k.up, k.failed]).toEqual([[], ["p0 type false"]]);
  });
  it("too big: stopped on the way, the length it gave is not believed", async () => {
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({ pull(c) { sent += 1 << 20; c.enqueue(new Uint8Array(1 << 20)); } });
    const k = kit([OK], () => new Response(body, { headers: { "content-length": "10" } }));
    await copyPhotos("e", k.d);
    expect(k.failed).toEqual(["p0 big false"]);
    expect(sent).toBeLessThan(PHOTO_MAX + (3 << 20));
  });
  it("gone, a server's trouble, silence: tried again later; the others go on", async () => {
    const answers = [() => new Response(null, { status: 403 }), () => new Response(null, { status: 503 }), () => Promise.reject(new DOMException("x", "TimeoutError")), () => new Response(JPG)];
    const k = kit([OK, OK, OK, OK], () => answers.shift()!());
    expect(await copyPhotos("e", k.d)).toEqual({ done: 1, failed: 3 });
    expect(k.failed).toEqual(["p0 gone true", "p1 http true", "p2 timeout true"]);
    expect(k.up).toEqual(["co/p3.jpeg"]);
  });
  it("a body that hangs ends with the same ten seconds", async () => {
    const stop = new AbortController();
    const k = kit([OK], async () => new Response(new ReadableStream({ start: (c) => stop.signal.addEventListener("abort", () => c.error(new Error("aborted"))) })), { timeout: () => stop.signal });
    const run = copyPhotos("e", k.d);
    setTimeout(() => stop.abort(), 5);
    await run;
    expect(k.failed).toEqual(["p0 timeout true"]);
  });
});

describe("С7: a stop anywhere leaves nothing behind", () => {
  it("not stored by us — again; not needed any more — the object goes; another worker has it — left alone", async () => {
    const no = kit([OK], () => new Response(JPG), { upload: async () => false });
    await copyPhotos("e", no.d);
    expect(no.failed).toEqual(["p0 store true"]);
    const gone = kit([OK], () => new Response(JPG), { stored: async () => false });
    await copyPhotos("e", gone.d);
    expect(gone.removed).toEqual(["co/p0.jpeg"]);
    const other = kit([OK], () => new Response(JPG), { stored: async () => null });
    await copyPhotos("e", other.d);
    const taken = kit([OK], () => new Response(JPG), { path: async () => null });
    await copyPhotos("e", taken.d);
    expect([other.removed, taken.up, taken.failed]).toEqual([[], [], []]);
  });
  it("a minute's work: what is left waits, its tries are not spent", async () => {
    const k = kit([OK, OK, OK], () => (k.clock(RUN_MS), new Response(JPG)));
    await copyPhotos("e", k.d);
    expect([k.up.length, k.queue.length]).toEqual([1, 2]);
  });
  it("the database is silent: it ends, nobody is told of an error", async () => {
    const k = kit([OK], () => new Response(JPG), { claim: async () => { throw new Error("rpc"); } });
    expect(await copyPhotos("e", k.d)).toEqual({ done: 0, failed: 0 });
  });
});
