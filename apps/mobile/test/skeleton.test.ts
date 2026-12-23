import { describe, expect, it } from "vitest";
import { motion } from "@octo/design-tokens";
import { firstLoadRecords, firstLoadWaiting } from "../src/ui/firstLoadRule";
import { skeletonStep } from "../src/ui/skeletonRules";

const base = { delayMs: motion.spinnerDelayMs, minMs: motion.skeletonMinMs };

describe("#5132 skeleton: the delay and the minimum time on screen", () => {
  it("nothing for spinnerDelayMs (300), then the skeleton", () => {
    expect(skeletonStep({ ...base, waiting: true, since: 1000, shownAt: null, now: 1000 })).toEqual({ phase: "blank", wake: 300 });
    expect(skeletonStep({ ...base, waiting: true, since: 1000, shownAt: null, now: 1299 })).toEqual({ phase: "blank", wake: 1 });
    expect(skeletonStep({ ...base, waiting: true, since: 1000, shownAt: null, now: 1300 })).toEqual({ phase: "skeleton", wake: null });
  });
  it("data before the delay — the content at once, no skeleton", () => {
    expect(skeletonStep({ ...base, waiting: false, since: null, shownAt: null, now: 1200 })).toEqual({ phase: "content", wake: null });
  });
  it("once shown it stays skeletonMinMs (500), even when the data came", () => {
    expect(skeletonStep({ ...base, waiting: false, since: null, shownAt: 1300, now: 1310 })).toEqual({ phase: "skeleton", wake: 490 });
    expect(skeletonStep({ ...base, waiting: false, since: null, shownAt: 1300, now: 1800 })).toEqual({ phase: "content", wake: null });
  });
  it("a long wait keeps it, with no timer", () => {
    expect(skeletonStep({ ...base, waiting: true, since: 1000, shownAt: 1300, now: 9000 })).toEqual({ phase: "skeleton", wake: null });
  });
});

describe("#5132 the company's first read: only when there is nothing to show", () => {
  const first = { mode: "cloud" as const, online: true, failed: false, company: false, records: 0 };
  it("signed in on a new device, not read yet", () => expect(firstLoadWaiting(first)).toBe(true));
  it("not for data on the phone, the demo, no network or a failed read", () => {
    expect(firstLoadWaiting({ ...first, company: true })).toBe(false);
    expect(firstLoadWaiting({ ...first, records: 1 })).toBe(false);
    expect(firstLoadWaiting({ ...first, mode: "demo" })).toBe(false);
    expect(firstLoadWaiting({ ...first, online: false })).toBe(false);
    expect(firstLoadWaiting({ ...first, failed: true })).toBe(false);
  });
});

describe("#5132 records made before the first read", () => {
  const empty = { customers: [], leads: [], jobs: [], estimates: [], tasks: [], visits: [] };
  it("an empty phone has none", () => expect(firstLoadRecords(empty)).toBe(0));
  it.each(Object.keys(empty) as (keyof typeof empty)[])("%s counts — then it is shown, no skeleton", (k) => {
    const records = firstLoadRecords({ ...empty, [k]: [{}] });
    expect(records).toBe(1);
    expect(firstLoadWaiting({ mode: "cloud", online: true, failed: false, company: false, records })).toBe(false);
  });
});
