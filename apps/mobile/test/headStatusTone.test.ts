/**
 * #3770 (the founder 03.12, answer to #3774: «статусы покрасит надо везде . В работах я вообще не увидел статус»):
 * - the status under the name (`HeadStatus`) is drawn in the status's tone `status[x].text` — as the record's badge in a list —
 *   never in `mut`;
 * - the job card says its status under the name (in both looks) and not a second time in the «Сейчас» card.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");
const body = (text: string, start: string) => {
  const from = text.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  const next = text.indexOf("\nexport function ", from + start.length);
  return text.slice(from, next === -1 ? undefined : next);
};

describe("#3770 the status under the name is in the status's tone", () => {
  const head = body(src("src/ui/templates/screenHeader.tsx"), "export function HeadStatus(");
  it("HeadStatus takes `status[x].text`, not `mut`", () => {
    expect(head).toMatch(/c\.status\[status\]\.text/);
    expect(head).not.toMatch(/c\.mut|tone="mut"/);
  });
  it("the job's header has its status and the «Сейчас» card does not repeat it", () => {
    const job = src("src/app/job/[id].tsx");
    expect(job).toMatch(/status: \{ name: st\.status, label: t\(st\.label\) \}/);
    const now = job.slice(job.indexOf("const nowCard = ("), job.indexOf("const nowCard = (") + 1500);
    expect(now).not.toMatch(/status=\{\{/);
  });
});
