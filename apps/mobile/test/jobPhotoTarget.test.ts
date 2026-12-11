/** #4140: «＋ → Добавить фото» on a job — the camera at once only for the one on the visit, on site or at work; else as before. */
import { describe, expect, it } from "vitest";
import type { Visit } from "../src/data/types";
import { jobPhotoTarget } from "../src/features/jobHistory";

const v = (step: Visit["step"], techId = "m-alex") => ({ id: "v1", jobId: "j1", step, techId, start: "2026-12-11T17:00:00Z" }) as unknown as Visit;

describe("jobPhotoTarget (#4140)", () => {
  it("my visit on site — the camera, «до»; at work — the camera, «во время» (photoStageOf, #4185)", () => {
    expect(jobPhotoTarget(v("on_site"), "m-alex")).toEqual({ to: "camera", visitId: "v1", kind: "before" });
    expect(jobPhotoTarget(v("working"), "m-alex")).toEqual({ to: "camera", visitId: "v1", kind: "during" });
  });
  it("another's visit (the office looking) — the visit opens, never the technician's «после» by one tap", () => {
    expect(jobPhotoTarget(v("working", "m-ivan"), "m-alex")).toEqual({ to: "visit", visitId: "v1" });
    expect(jobPhotoTarget(v("working"), null)).toEqual({ to: "visit", visitId: "v1" });
  });
  it("not started or on the way — the visit opens (no photos before the work)", () => {
    for (const s of ["scheduled", "en_route"] as Visit["step"][]) expect(jobPhotoTarget(v(s), "m-alex")).toEqual({ to: "visit", visitId: "v1" });
  });
  it("no open visit — the job's «Фото»", () => {
    expect(jobPhotoTarget(undefined, "m-alex")).toEqual({ to: "photos" });
  });
});
