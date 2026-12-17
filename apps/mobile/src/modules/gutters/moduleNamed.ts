import { DOC_LANGS, tFor } from "@/i18n/translate";
import { LEN_FORMATS } from "./canvas/format";
import type { AutoNamed } from "./estimate";
import { colourlessPart, partName, partNameDotted } from "./prices";

/**
 * #4468 (rule 7): the item is still named as the module named it — «создать» (the price list, the card) names it in the APP's language
 * («Anchor · пластиковый»), any length format, the part or its every-colour item; then the client's line takes the client's words.
 * A name a person gave the item is theirs and stays. #4370 п.2: the name before the brackets («… · Aluminum · White») is the module's too —
 * an item made then still takes the client's words (and the new name) on the line.
 */
export const moduleNamed: AutoNamed = (it, part) => {
  const ps = [part, colourlessPart(part)];
  return DOC_LANGS.some((l) => LEN_FORMATS.some((f) => ps.some((p) => [partName, partNameDotted].some((name) => name(tFor(l), p, f).slice(0, 200) === it.name))));
};
