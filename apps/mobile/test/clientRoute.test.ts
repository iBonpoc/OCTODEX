import { describe, expect, it } from "vitest";
import { dueJobOf, routeTargetOf } from "@/features/client/nextStep";

const a = { id: "a" };
const b = { id: "b" };

describe("#5105: the client's «Маршрут»", () => {
  it("one address — that one; none — nothing", () => {
    expect(routeTargetOf([a], undefined)).toBe(a);
    expect(routeTargetOf([], "a")).toBeUndefined();
  });
  it("two addresses — the nearest visit's one", () => {
    expect(routeTargetOf([a, b], "b")).toBe(b);
  });
  it("two addresses and no visit (or a visit elsewhere) — ask", () => {
    expect(routeTargetOf([a, b], undefined)).toBe("ask");
    expect(routeTargetOf([a, b], "gone")).toBe("ask");
  });
});

describe("#5105: the job «К оплате» names", () => {
  it("every unpaid invoice of one job — that job", () => expect(dueJobOf([{ jobId: "j1" }, { jobId: "j1" }])).toBe("j1"));
  it("two jobs, an invoice without a job, or none — no name", () => {
    expect(dueJobOf([{ jobId: "j1" }, { jobId: "j2" }])).toBeUndefined();
    expect(dueJobOf([{ jobId: "j1" }, {}])).toBeUndefined();
    expect(dueJobOf([])).toBeUndefined();
  });
});
