/** #5517: what one answer writes into the option, and one «Вернуть» takes back — all of it, the changed line's own number too. Pure */
import type { CustomLine } from "@octo/estimating-engine";
import type { LinkedQty } from "@/modules/registry";

export interface LinkedWrite { id: string; from: string; to: string; words?: { from?: string; to?: string } }
export const linkedWrites = (ask: LinkedQty, line: { id: string; from: string; to: string }): LinkedWrite[] =>
  [line, ...ask.change].map(({ id, from, to }) => {
    const w = ask.words.find((x) => x.id === id);
    return { id, from, to, ...(w ? { words: { from: w.from, to: w.to } } : {}) };
  });
/** a line edited since stays as edited; deleted since — it does not come back. The changed line has its new number already */
export const writeLinked = <L extends CustomLine>(lines: readonly L[], ws: readonly LinkedWrite[], back = false): L[] =>
  lines.map((l) => {
    const w = ws.find((x) => x.id === l.id);
    if (!w || (String(l.quantity) !== (back ? w.to : w.from) && (back || String(l.quantity) !== w.to))) return l;
    const next = { ...l, quantity: back ? w.from : w.to };
    const [is, put] = back ? [w.words?.to, w.words?.from] : [w.words?.from, w.words?.to];
    if (!w.words || l.description !== is) return next;
    if (put) return { ...next, description: put };
    const { description: _d, ...bare } = next;
    return bare as L;
  });
