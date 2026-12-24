/**
 * #5146 п.9 (founder 23.12: «не нравится, как дергается»): the jump of a problem banner to a line — the page's move and the cursor,
 * in an order that does not let them fight. A phone: the page first, the cursor (and with it the keyboard) after the glide is
 * over — started together, the keyboard's own adjustment of the scroll (`automaticallyAdjustKeyboardInsets`) works from the place the
 * page is leaving. The web: the cursor at once WITHOUT a scroll of its own (a phone's browser opens the keyboard only inside the
 * press), then the glide — a plain focus jumped the page there in one frame. Pure; test/estimateReveal.test.ts.
 */
export function revealThenFocus(o: {
  web: boolean;
  reduce: boolean;
  /** bring the line into view (the glide or, under reduced motion, the jump); `done` — once the jump is made */
  scroll: (done?: () => void) => void;
  /** the cursor into the field, without scrolling the page */
  focus: () => void;
  /** how long the glide takes */
  waitMs: number;
}): () => void {
  if (o.web) {
    o.focus();
    o.scroll();
    return () => {};
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  o.scroll(() => {
    if (gone) return;
    if (o.reduce) o.focus();
    else timer = setTimeout(o.focus, o.waitMs);
  });
  return () => {
    gone = true;
    if (timer !== undefined) clearTimeout(timer);
  };
}
