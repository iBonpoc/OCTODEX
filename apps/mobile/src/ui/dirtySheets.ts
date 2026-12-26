/**
 * Everything on screen with unsaved work (#1912, #5358): «Обновить» must never throw such work away. One list for all of it — a `Sheet`
 * with `dirty`, a full-screen form (`useUnsavedForm`, also inside `useLeaveGuard`), the drawing under a stroke. The update asks each one
 * through its OWN question («Сохранить изменения?» — DS rule 10) and goes on only when none is left unanswered.
 */
export type DirtySheet = {
  /** open the question (Save / Don't save / Cancel); `discard` — «Не сохранять» of one that stays on the screen (a form) */
  ask: (discard: () => void) => void;
  /** its question is a window that says when it is up (`noteQuestionShown`); one that never comes up ends the wait soon */
  shows?: boolean;
};

/** a «Сохранить» that leaves the thing dirty (a missing field, a second question of its own) calls the update off after this */
export const SAVE_WAIT_MS = 1500;
/** a question window not up this long after `ask` is not coming: the button comes back */
export const SHOW_WAIT_MS = 1500;

const open = new Set<DirtySheet>();
const subs = new Set<() => void>();
/** a «Cancel» in the question: whoever waits for the sheets to settle stops waiting */
const cancels = new Set<() => void>();
const shown = new Set<() => void>();

export function registerDirtySheet(s: DirtySheet): () => void {
  open.add(s);
  subs.forEach((f) => f());
  return () => {
    open.delete(s);
    subs.forEach((f) => f());
  };
}

export const dirtySheetCount = () => open.size;
export const noteQuestionShown = () => [...shown].forEach((f) => f());
export const noteQuestionCancelled = () => [...cancels].forEach((f) => f());

/**
 * Asks the open unsaved sheets one by one (the last opened first): true — none is left (saved or discarded), false — the person cancelled.
 * `maxWaitMs`: a question nobody answers for this long counts as «no» (the person left it); the update does not hang forever.
 */
export function settleDirtySheets(maxWaitMs = 10 * 60 * 1000): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      subs.delete(step);
      cancels.delete(stop);
      shown.delete(up);
      clearTimeout(timer);
      clearTimeout(missing);
      resolve(ok);
    };
    const asked = new WeakSet<DirtySheet>();
    const dropped = new WeakSet<DirtySheet>();
    let pending: DirtySheet | null = null;
    let missing: ReturnType<typeof setTimeout> | undefined;
    const up = () => clearTimeout(missing);
    function step() {
      if (done) return;
      const left = [...open].filter((s) => !dropped.has(s));
      if (left.length === 0) return finish(true);
      // one question at a time: the next one waits while the asked one is still unanswered
      if (pending && open.has(pending) && !dropped.has(pending)) return;
      const next = left.filter((s) => !asked.has(s)).pop();
      if (next) {
        asked.add(next);
        pending = next;
        clearTimeout(missing);
        if (next.shows) missing = setTimeout(() => open.has(next) && !dropped.has(next) && finish(false), SHOW_WAIT_MS);
        next.ask(() => {
          dropped.add(next);
          step();
        });
      }
    }
    const stop = () => finish(false);
    const timer = setTimeout(() => finish(false), maxWaitMs);
    subs.add(step);
    cancels.add(stop);
    shown.add(up);
    step();
  });
}
