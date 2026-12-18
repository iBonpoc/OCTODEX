/**
 * #537: a module's note on an estimate can have its way out done in place (`run`: one press, the core says what came of it with
 * «Вернуть») instead of an address (`action`). The press — `pressNote`; the card (EstimateCard `ModuleNoteCard`) only shows its words.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { pressNote, type ModuleEstimateStore, type ModuleNote } from "../src/modules/registry";
import { markUndo } from "../src/data/undo";

const store = {} as ModuleEstimateStore;
const action = { id: "go", labelKey: "mod.gutters.est.staleUpdate", icon: "pencil", href: "/module/gutters/view?m=m1" } as ModuleNote["action"];

describe("a module's note — the press (#537)", () => {
  it("an address: the press goes there (as before)", () => {
    expect(pressNote({ action }, store)).toEqual({ go: "/module/gutters/view?m=m1" });
  });
  it("in place: the module's run gets the store; its words and «Вернуть» come back to be said", () => {
    const undo = markUndo(() => {});
    const run = vi.fn(() => ({ saidKey: "common.done" as never, undo }));
    const r = pressNote({ action, run: { id: "do", labelKey: "common.done" as never, icon: "check", run } }, store);
    expect(run).toHaveBeenCalledWith(store);
    expect(r).toEqual({ say: "common.done", undo });
  });
  it("in place, refused: only the words, no «Вернуть», nothing to go to", () => {
    const r = pressNote({ run: { id: "do", labelKey: "common.done" as never, icon: "check", run: () => ({ refusedKey: "common.error" as never }) } }, store);
    expect(r).toEqual({ say: "common.error" });
  });
  it("neither: nothing", () => {
    expect(pressNote({}, store)).toBeNull();
  });
});
