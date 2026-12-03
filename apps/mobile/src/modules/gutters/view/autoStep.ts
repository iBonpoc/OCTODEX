/**
 * #3027 / #3674 / #3673: WHEN the estimate step of a measurement's card runs by itself — a pure rule, so it is tested without a screen.
 * The step runs once per arrival (after «Готово» on the canvas: from=draw) and once per link (the draft got its lead or client while the
 * card is open). Its own sent or signed estimate is never changed by itself — that is `autoEstimate` (estimateLink.ts), checked after this.
 *
 * The 1280 panel beside «Замеры» (#3673): it runs the step only for a link made IN it (its own «Привязать»). A link made elsewhere while
 * the panel is mounted (the card's own screen over it) is that screen's — so the step never runs twice for one link.
 */
export type AutoStepState = { who: string | null; done: boolean };

export type AutoStepInput = {
  /** the lead or the address the measurement is linked to now (null — a draft) */
  who: string | null;
  /** may see and make estimates (a tech — never by itself) */
  money: boolean;
  /** shown in the 1280 panel, not as its own screen */
  panel: boolean;
  /** a link was just made in THIS card's sheet */
  ownLink: boolean;
};

/** `step` — try the step now (then `autoEstimate` decides); `say` — only say the link made here; `none` — nothing */
export type AutoStepAct = "step" | "say" | "none";

/** the first state of a card: after «Готово» on the canvas the step is due once; any other arrival — only after a link */
export function autoStepStart(who: string | null, fromDraw: boolean): AutoStepState {
  return { who, done: !fromDraw };
}

export function autoStepDecide(prev: AutoStepState, x: AutoStepInput): { next: AutoStepState; act: AutoStepAct } {
  const quiet: AutoStepAct = x.ownLink ? "say" : "none";
  // a tech: nothing by itself; the panel: only for its own link (the screen over it owns any other)
  if (!x.money || (x.panel && !x.ownLink)) return { next: prev, act: quiet };
  // linked = was a draft (no lead, no client) and now has one; A → B without a draft in between is a move, not a link
  const linked = !prev.who && !!x.who;
  if (prev.done && !linked) return { next: { who: x.who, done: true }, act: quiet };
  return { next: { who: x.who, done: true }, act: "step" };
}

/** #3675: an estimate made offline has no number yet (the server gives it) — then «в смету» in words, never «в смету » with a gap */
type Tr = (key: "mod.gutters.est.joined" | "mod.gutters.est.joinedNoNum" | "mod.gutters.est.addTo" | "mod.gutters.est.addToNoNum", p?: { n: string }) => string;
export const joinedSaid = (t: Tr, n?: string | null) => (n ? t("mod.gutters.est.joined", { n }) : t("mod.gutters.est.joinedNoNum"));
export const addToLabel = (t: Tr, n?: string | null) => (n ? t("mod.gutters.est.addTo", { n }) : t("mod.gutters.est.addToNoNum"));
