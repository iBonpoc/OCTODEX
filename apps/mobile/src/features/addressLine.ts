/**
 * The address as one line, each piece once (#4867, #4879). Pure, no imports — the cloud mappers use it too; re-exported by `features/properties.ts`.
 */
/**
 * The one-line address from its parts (#4867: «…, CA 91367, CA 91367»): a street that already carries the town / state / ZIP, or a town line that
 * repeats a piece of it, said the piece twice. Pieces (between commas) are compared without case and spacing; the first one stays, in its place. Whole pieces only: «Northridge CA 91367» (no comma) and «Northridge, CA 91367» are not the same piece.
 */
export function joinAddress(...xs: (string | undefined)[]): string | undefined {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of xs) {
    for (const part of (x ?? "").split(",")) {
      const t = part.trim().replace(/\s+/g, " ");
      const key = t.toLowerCase();
      if (!t || seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
  }
  return out.join(", ") || undefined;
}

/**
 * The pieces of `rest` that `first` does not already say (#4879): the street line of an older record carries its town / state / ZIP, and the
 * town line says them again — for two fields shown apart (the portal's «address» and «city»), each piece stands once, in the first. Pure display;
 * the stored data is not touched.
 */
export function addressRest(first: string | undefined, ...rest: (string | undefined)[]): string {
  const have = new Set((first ?? "").split(",").map((x) => x.trim().replace(/\s+/g, " ").toLowerCase()).filter(Boolean));
  return (joinAddress(...rest) ?? "")
    .split(", ")
    .filter((x) => x && !have.has(x.toLowerCase()))
    .join(", ");
}

/** a lead's place as the screens show it (#4879): `full` one line; `title` the street (else the town); `sub` what the title does not say — the town and «ST zip», each once */
export function leadPlace(l: { address?: string; city?: string; state?: string; zip?: string }): { full: string; title?: string; sub?: string } {
  const stateZip = [l.state, l.zip].filter(Boolean).join(" ");
  const title = l.address || l.city || undefined;
  return {
    full: joinAddress(l.address, l.city, stateZip) ?? "",
    title,
    sub: addressRest(title, l.city, stateZip) || undefined,
  };
}

/** a client property's second line (#4879): the town and «ST zip» it has, minus what its street already says */
export function propertySub(p: { address?: string; city: string; place?: { city: string; state?: string; zip?: string } }): string | undefined {
  const rest = p.place ? addressRest(p.address || p.place.city, p.place.city, [p.place.state, p.place.zip].filter(Boolean).join(" ")) : addressRest(p.address, p.city);
  return rest || undefined;
}
