/** #5362 (review of PR #5415): a refusal with no record of its own opens the sync sheet — one handler for every place, not a check in each. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const pushed: string[] = [];
let sheets = 0;
vi.mock("expo-router", () => ({ router: { push: (h: string) => pushed.push(h) } }));
vi.mock("@/ui/syncState", () => ({ openSyncSheet: () => sheets++ }));

const src = join(__dirname, "../src");
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));

describe("#5362: where an attention item opens", () => {
  it("no record of its own (and the old settings address) — the sheet; else its record", async () => {
    const { openAttention } = await import("../src/features/openAttention");
    const item = (href: string) => ({ kind: "rejected", refId: "r", href }) as Parameters<typeof openAttention>[0];
    openAttention(item("/settings/profile"));
    openAttention(item("/settings"));
    openAttention(item("/lead/l1"));
    expect(sheets).toBe(2);
    expect(pushed).toEqual(["/lead/l1"]);
  });
  it("guard: no screen pushes `attentionHref` itself", () => {
    const bad = files(src).filter((f) => !f.endsWith("openAttention.ts") && /router\.\w+\(\s*(?:[^()\n]*\?\?\s*)?attentionHref\(|:\s*attentionHref\(worst\)\)|\?\?\s*attentionHref\(/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});
