/**
 * unit:undoBrand — #1261 (the director's 4th review of #1244): «Отменить» is all or nothing, and the TYPES hold it. The
 * toast takes only a GuardedUndo; only the store makes one (mutate, undoTogether — markUndo), plus the plain wrappers of
 * data/undo.ts (NO_UNDO, withAfter, whenLate, orElse, localUndo — a screen's own state, TOO_LATE — the showcase) and the
 * module's asUndo (what moduleOp gave). A screen's `() => { a(); b(); }` does not compile (checked below by
 * @ts-expect-error: if the brand were dropped, tsc fails on the unused directive). Each escape is checked here by file.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";

// the module's data reads the cloud client (not used here): as the gutters tests do
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/cloud/ops", () => ({ PermanentError: class extends Error {}, uploadPhoto: () => null }));
import { localUndo, NO_UNDO, orElse, TOO_LATE, whenLate, withAfter, type GuardedUndo } from "../src/data/undo";
import type { UndoParts } from "../src/data/store";

const SRC = join(__dirname, "..", "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
const all = files(SRC).map((f) => ({ rel: relative(SRC, f).split("\\").join("/"), text: readFileSync(f, "utf8") }));

/** what the toast takes (overlays.tsx useToast().show) */
type Show = (text: string, undo?: GuardedUndo) => void;
const show: Show = () => {};

describe("unit:undoBrand — the toast takes only the store's undo", () => {
  it("types: a plain function, two undos in one, a boolean function — none compiles", () => {
    const a = NO_UNDO;
    const b = TOO_LATE;
    // @ts-expect-error a screen's own function is not an undo
    show("x", () => {});
    // @ts-expect-error two undos one after another — a silent half undo
    show("x", () => {
      a();
      b();
    });
    // @ts-expect-error a function returning boolean is not branded either
    show("x", () => true);
    show("x", a);
    show("x", withAfter(a, () => {}));
    // @ts-expect-error undoTogether takes the store's undos only: a screen's arrow around one is not (review of #1279)
    const parts: UndoParts = [a, () => b()];
    void parts;
    // @ts-expect-error a store's undo is not a screen's own state (review of #1279 №1)
    localUndo(a);
    // @ts-expect-error withAfter takes the store's undo, not a function of the screen
    withAfter(() => true, () => {});
    expect(true).toBe(true);
  });
  it("markUndo is the store's alone; a cast to GuardedUndo only in data/undo.ts and the module's asUndo", () => {
    const marks = all.filter((f) => /\bmarkUndo\b/.test(f.text)).map((f) => f.rel).sort();
    expect(marks).toEqual(["data/store.tsx", "data/undo.ts"]);
    const casts = all.filter((f) => /as (unknown as )?(import\([^)]*\)\.)?GuardedUndo\b/.test(f.text)).map((f) => f.rel).sort();
    expect(casts).toEqual(["data/undo.ts", "modules/gutters/data.ts"]);
  });
  it("localUndo holds a screen's own state only: no store action (by name, destructured too), no undo, no call without arguments", () => {
    // the store's functions by name (StoreCtx in store.tsx): `const { addLead } = store` is caught too
    const store = readFileSync(join(SRC, "data", "store.tsx"), "utf8");
    const ctx = store.slice(store.indexOf("interface StoreCtx {"), store.indexOf("\n}\n", store.indexOf("interface StoreCtx {")));
    const names = [...ctx.matchAll(/^  (\w+)\??:/gm)].map((m) => m[1]!).filter((n) => !["db", "mode", "role", "online"].includes(n));
    expect(names.length).toBeGreaterThan(50);
    const storeCall = new RegExp(String.raw`\b(?:${names.join("|")})\(`);
    const bad: string[] = [];
    for (const f of all) {
      for (const m of f.text.matchAll(/localUndo\(/g)) {
        let depth = 0;
        let end = m.index! + "localUndo".length;
        for (let i = end; i < f.text.length; i++) {
          if (f.text[i] === "(") depth++;
          else if (f.text[i] === ")" && --depth === 0) {
            end = i;
            break;
          }
        }
        const body = f.text.slice(m.index! + "localUndo(".length, end);
        // the one allowed: a client import's undo is the run's own (the server's, the demo's per card), then a read
        const rest = f.rel === "app/client/import.tsx" ? body.replace(/r\.driver\.undo\(\)/, "").replace(/store\.refresh\(\)/, "") : body;
        // not a function written right here (`localUndo(back)`), a store action, an undo, a call without arguments
        if (!/^\s*\(\)\s*=>/.test(body) || storeCall.test(rest) || /\bstore\.(?!db\b)\w+\(/.test(rest) || /\bundo\w*\(|\.undo\(|\b\w+\(\)/.test(rest.replace(/^\s*\(\)\s*=>/, "")))
          bad.push(`${f.rel}: ${body.slice(0, 80)}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it("#1329 (б): the Gutters canvas's «Вернуть» is a write of the drawing before — each of its localUndo writes through `commit(`, never the store", () => {
    // decision of the director (shift 40, 16.12.2026): not the store's undo — the canvas's own «Назад» history and `saver.flush` stay
    // one path; a failed write stays «не отправлено» and is sent again (test/gutterUndoWrite.test.ts — what it writes)
    const f = all.find((x) => x.rel === "modules/gutters/draw/DrawScreen.tsx")!;
    const bodies: string[] = [];
    for (const m of f.text.matchAll(/localUndo\(/g)) {
      let depth = 0;
      let end = m.index! + "localUndo".length;
      for (let i = end; i < f.text.length; i++) {
        if (f.text[i] === "(") depth++;
        else if (f.text[i] === ")" && --depth === 0) {
          end = i;
          break;
        }
      }
      bodies.push(f.text.slice(m.index! + "localUndo(".length, end));
    }
    expect(bodies.length).toBeGreaterThan(10);
    // #5314, by name: «Выбрано для всего чертежа» from the estimate — the canvas is already left (no «Назад» of it): the drawing before is
    // written by the same `saver.flush`, the estimate's part goes by the store's own undo
    const chosen = bodies.filter((b) => b.includes("saver.flush(mm, toElements(before, mm.id))"));
    expect(chosen.length).toBe(1);
    expect(bodies.filter((b) => !chosen.includes(b)).filter((b) => !/\bcommit\(/.test(b) || /\bstore\.|moduleOp|undoTogether|asUndo/.test(b))).toEqual([]);
  });
  it("no way around the types near the toast: no cast in what toast.show / an onUndo gets; asUndo only in a module's data.ts", () => {
    const bad: string[] = [];
    for (const f of all) {
      for (const m of f.text.matchAll(/\b(?:toast\.show|show|onUndo|say|saved|done)\(/g)) {
        let depth = 0;
        let end = m.index! + m[0].length - 1;
        for (let i = end; i < f.text.length; i++) {
          if (f.text[i] === "(") depth++;
          else if (f.text[i] === ")" && --depth === 0) {
            end = i;
            break;
          }
        }
        const args = f.text.slice(m.index!, end);
        if (/\bas (never|any|unknown)\b|GuardedUndo/.test(args)) bad.push(`${f.rel}: ${args.slice(0, 80)}`);
      }
      if (/\basUndo\(/.test(f.text) && !/^modules\/[^/]+\/data\.ts$/.test(f.rel)) bad.push(`${f.rel}: asUndo`);
    }
    expect(bad).toEqual([]);
  });
  it("#5386: an undo called by a screen — its answer is read (false — too late, nothing went back), never dropped", () => {
    // `x?.undo();` as a statement: the screen goes on as if it went back. Left, not money: a new job and a
    // drawing's estimate take back at once, before anything is sent; the imports list's `undo` is the screen's own (it says what the server answered)
    const LEFT: Record<string, number> = { "app/client/imports.tsx": 1, "app/job/new.tsx": 1, "modules/gutters/estimateLink.ts": 1 };
    const call = String.raw`(?:void\s+)?(?:\w+\??\.)*undo\w*(?:\?\.)?\(\)`;
    // a statement of its own; or the whole body / the value of a press handler (React drops what it returns)
    const statement = new RegExp(String.raw`(?:^|[;{)]|=>|&&|\|\|)\s*${call};`, "i");
    const press = new RegExp(String.raw`\bon[A-Z]\w*(?:=\{|:\s*)(?:\(\)\s*=>\s*(?:\{\s*)?${call}\s*[},]|(?:\w+\??\.)+undo\s*[},])`, "i");
    const dropped = (text: string) => text.split("\n").filter((l) => statement.test(l) || press.test(l)).length;
    for (const l of ["  done?.undo();", "if (x) answer.undo?.();", "ok && done.undo();", "onPress={() => done?.undo()}", "onPress={() => { undo() }}", "onPress={done.undo}", "onPress: () => done.undo(),"]) expect([l, dropped(l)]).toEqual([l, 1]);
    for (const l of ["if (done.undo() === false) return;", "const r = undo();", "return undo();", "toast.show(x, undo);"]) expect([l, dropped(l)]).toEqual([l, 0]);
    const now = Object.fromEntries(all.filter((f) => f.rel !== "data/store.tsx").map((f) => [f.rel, dropped(f.text)] as const).filter(([, n]) => n > 0));
    expect(now).toEqual(LEFT);
  });
  it("a module's asUndo: the store's undo as it is; any other function — NO_UNDO (review of #1279 Б2)", async () => {
    const { asUndo } = await import("../src/modules/gutters/data");
    const { markUndo } = await import("../src/data/undo");
    let ran = 0;
    const own = asUndo(() => {
      ran++;
      return true;
    })!;
    expect(own).toBe(NO_UNDO);
    expect(own()).toBeUndefined();
    expect(ran).toBe(0);
    const storeMade = markUndo(() => true);
    expect(asUndo(storeMade)).toBe(storeMade);
    expect(asUndo(null)).toBeNull();
  });
  it("a store undo, once back, is done: a second call is too late; its readiness says no (review of #1279 №3)", async () => {
    const { markUndo, markOf } = await import("../src/data/undo");
    let n = 0;
    const u = markUndo(() => (n++, true), (v) => v === "ok");
    expect(markOf(u)!.ready("ok")).toBe(true);
    expect(markOf(u)!.ready("no")).toBe(false);
    expect(u()).toBe(true);
    expect(u()).toBe(false);
    expect(n).toBe(1);
    expect(markOf(u)!.ready("ok")).toBe(false);
  });
  it("the wrappers: withAfter only on true; whenLate says it and closes; orElse falls back on false only", () => {
    let after = 0;
    expect(withAfter(TOO_LATE, () => after++)()).toBe(false);
    expect(withAfter(NO_UNDO, () => after++)()).toBeUndefined();
    expect(withAfter(localUndo(() => {}), () => after++)()).toBe(true);
    expect(after).toBe(1);
    let late = 0;
    expect(whenLate(TOO_LATE, () => late++)()).toBeUndefined();
    expect(late).toBe(1);
    expect(orElse(TOO_LATE, localUndo(() => {}))()).toBe(true);
    expect(orElse(NO_UNDO, TOO_LATE)()).toBeUndefined();
  });
});
