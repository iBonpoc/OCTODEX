/**
 * The end cap's window (#3443, spec 72 §4.4): which action stands under the face's row. A cap on the end — «Удалить End Cap»
 * (dangerous, red, last: DS §9в.3); no cap (`noCap`, the crew butts the gutter to a wall) — «Поставить End Cap». One of them, never
 * both: the founder (02.12, #3429) «включить-выключить End Cap я бы сделал типа как удалить».
 */
export type EndCapAction = "remove" | "put";

export function endCapAction(capOff: boolean): EndCapAction {
  return capOff ? "put" : "remove";
}

/**
 * The face's row says where this end's cap goes after the flip (design- and crm-review #3443: it said the line's side, not this
 * end's — «End Cap · L» over «End Cap станет L»). `side` is THIS cap's side, as the window's title («End Cap · L»): the flip turns
 * the whole line's face, and every cap swaps to the other side.
 */
export function capAfterFlip(side: "L" | "R"): "L" | "R" {
  return side === "L" ? "R" : "L";
}

/**
 * The gutters whose face side the flip changed (#3830 п.4): the whole line turns with one gutter, and its face line is lit for a
 * moment so the eye finds the new side. `side` reads a gutter's side in a drawing (`houseSides(d)`).
 */
export function flippedRuns<R extends { id: string }>(before: readonly R[], after: readonly R[], sideBefore: (r: R) => "L" | "R", sideAfter: (r: R) => "L" | "R"): string[] {
  const was = new Map(before.map((r) => [r.id, sideBefore(r)]));
  return after.filter((r) => was.has(r.id) && was.get(r.id) !== sideAfter(r)).map((r) => r.id);
}
