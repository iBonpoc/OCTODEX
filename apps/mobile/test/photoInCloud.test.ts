/**
 * #1080 (docs/specs/86 С15): a visit photo read from the cloud says whether its file is there (repo.ts inCloudOf) — a row
 * whose file has not come is never asked of the bucket; a server without upload_status reads as «not known» (asked as before).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/cloud/client", () => ({ supabase: {} }));
import { inCloudOf } from "../src/cloud/repo";

describe("#1080 inCloudOf", () => {
  it("uploaded, or a key written — in the cloud", () => {
    expect(inCloudOf({ upload_status: "uploaded", storage_key: "c/f.jpg" })).toEqual({ inCloud: true });
    expect(inCloudOf({ storage_key: "c/f.jpg" })).toEqual({ inCloud: true }); // a server without the column
  });
  it("local / uploading — not yet", () => {
    expect(inCloudOf({ upload_status: "local", storage_key: null })).toEqual({ inCloud: false });
    expect(inCloudOf({ upload_status: "uploading", storage_key: null })).toEqual({ inCloud: false });
  });
  it("failed (shown as refused) or nothing known — no mark", () => {
    expect(inCloudOf({ upload_status: "failed", storage_key: null })).toEqual({});
    expect(inCloudOf({})).toEqual({});
  });
});
