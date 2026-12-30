/** #5517: what one answer writes into the option, and one «Вернуть» takes back — all of it, the changed line's own number too. Pure */
import type { CustomLine, LineSource } from "@octo/estimating-engine";
import type { LinkedQty } from "@/modules/registry";

type Mark = LineSource["linked"];
export interface LinkedWrite { id: string; from: string; to: string; words?: { from?: string; to?: string }; /** the mark of the answer before (`LineSource.linked`) */ mark?: Mark }
export const linkedWrites = (ask: LinkedQty, line: { id: string; from: string; to: string }, lines: readonly CustomLine[]): LinkedWrite[] =>
  [line, ...ask.change].map(({ id, from, to }) => {
    const w = ask.words.find((x) => x.id === id), mark = lines.find((l) => l.id === id)?.source?.linked;
    return { id, from, to, ...(w ? { words: { from: w.from, to: w.to } } : {}), ...(mark ? { mark } : {}) };
  });
const marked = <L extends CustomLine>(l: L, mark: Mark): L => {
  if (!l.source) return l;
  const { linked: _was, ...source } = l.source;
  return { ...l, source: mark ? { ...source, linked: mark } : source };
};
/** a line edited since stays as edited; deleted since — it does not come back. The changed line has its new number already */
export const writeLinked = <L extends CustomLine>(lines: readonly L[], ws: readonly LinkedWrite[], back = false): L[] =>
  lines.map((l) => {
    const w = ws.find((x) => x.id === l.id);
    if (!w || (String(l.quantity) !== (back ? w.to : w.from) && (back || String(l.quantity) !== w.to))) return l;
    const next = { ...l, quantity: back ? w.from : w.to };
    const [is, put] = back ? [w.words?.to, w.words?.from] : [w.words?.from, w.words?.to];
    if (w.words && l.description === is) {
      if (put) next.description = put;
      else delete next.description;
    }
    if (back) return marked(next, w.mark);
    // the words are the module's when it has just written them, or had and they stand
    const text = w.words ? w.words.to ?? "" : w.mark?.text === (l.description ?? "") ? w.mark.text : undefined;
    return marked(next, { qty: w.to, ...(text !== undefined ? { text } : {}) });
  });
