/**
 * #2010 (rule 5; С3): every form screen with its own «Сохранить» asks before «назад» drops what is typed — an EditorScreen with
 * `dirty`, or a `Screen form` with `useLeaveGuard` (its `back` in the header, its `sheet` drawn, `lift` before the screen leaves by
 * itself after a save). The browser's back, the iOS swipe and the Android «Назад» go through the same guard (usePreventRemove).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

const EDITORS = ["app/lead/new.tsx", "app/client/edit.tsx"];
const GUARDED = ["app/job/new.tsx", "app/company/[section].tsx", "app/company/schedule.tsx", "app/company/checklist/[id].tsx", "app/suppliers/[id].tsx", "app/purchase-order/[id].tsx"];

describe("#2010: the forms ask before «назад» drops the edits", () => {
  it.each(EDITORS)("%s — an EditorScreen with `dirty`", (f) => {
    const s = src(f);
    expect(s).toMatch(/<EditorScreen/);
    expect(s).toMatch(/\n\s+dirty=\{dirty\}/);
  });
  it.each(GUARDED)("%s — useLeaveGuard: the header's back, the sheet, `lift` before its own way out", (f) => {
    const s = src(f);
    expect(s).toMatch(/useLeaveGuard\(\{\s*dirty/);
    expect(s).toMatch(/<Screen\s+form\b/);
    expect(s).toMatch(/\bback=\{guard\.back\}/);
    expect(s).toMatch(/\{guard\.sheet\}/);
    expect(s).toMatch(/guard\.lift\(\)/);
    // the guarded form has no second, header-only question of its own
    expect(s).not.toMatch(/onLeave=\{/);
  });
});
