/**
 * #5173: of an estimate's line a person wrote himself — could it be a work on the gutters? One word about a gutter, a downspout, their parts or
 * about taking the old ones off is enough («Extra gutters, lifetime warranty»): the sheet does not speak for it. With none of them («City
 * permit», «Dumpster») it stands in «Также по смете». The words are the three languages an estimate is written in. Pure.
 */
const word = (...alts: string[]) => new RegExp(`(?<!\\p{L})(?:${alts.join("|")})`, "iu");

const ABOUT = word(
  // the gutter and its parts
  "gutter", "eaves?\\s?trough", "guard", "leaf", "miter", "mitre", "end[\\s._-]*cap", "splash", "seamless",
  "ж[её]лоб", "водост", "водосл", "водоотв", "слив", "сетк", "заглуш", "гаттер",
  "canal[oóe]n?", "canaleta", "tapa", "malla", "protector",
  // the downspout
  "down\\s?spout", "down\\s?pipe", "drain\\s?pipe", "leader", "rain[\\s._-]*chain", "elbow", "outlet", "труб", "колен", "воронк", "даунспаут", "bajante", "bajada", "codo", "cadena",
  // taking the old one off
  "remov", "tear", "take[\\s-]*(off|down|out)", "demo(?!n)", "strip", "dispos", "haul", "old", "сня", "демонт", "убра", "вывоз", "вывез", "вывести", "утилиз", "стар", "снос", "снес",
  "quit", "retir", "desmont", "desinstal", "acarre", "desech", "viej",
);
/** something drawn is not in the estimate: a line that puts something up may be it */
const PUTS_UP = word("install", "replac", "hang", "mount", "put[\\s-]*up", "new", "установ", "монтаж", "замен", "повес", "постав", "нов", "instal", "reempl", "coloca", "cambi", "nuev");

export const likeGutters = (name: string, missing = false) => ABOUT.test(name) || (missing && PUTS_UP.test(name));
