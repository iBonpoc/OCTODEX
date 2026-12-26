/**
 * The address as one line, each piece once (#4867, #4879). Pure, no imports — the cloud mappers use it too; re-exported by `features/properties.ts`.
 */
/** «CA 91367», «CA 91367-1234», «91367» — a state and ZIP piece (a ZIP is needed: a lone «CA» ends too many words) */
const STATE_ZIP = /^(?:[a-z]{2} )?\d{5}(?:-\d{4})?$/;

/**
 * The one-line address from its parts (#4867: «…, CA 91367, CA 91367»): a street that already carries the town / state / ZIP, or a town line that
 * repeats a piece of it, said the piece twice. Pieces (between commas) are compared without case and spacing; the first one stays, in its place.
 * #5381: a street typed in one line without the comma («… Woodland Hills CA 91367») ends with the «ST ZIP» — and may end with the town before
 * it: those later pieces are not said again either. Display only: the stored data is not touched.
 */
export function joinAddress(...xs: (string | undefined)[]): string | undefined {
  const pieces = xs
    .flatMap((x) => (x ?? "").split(","))
    .map((x) => x.trim().replace(/\s+/g, " "))
    // #5331: «—» between commas is the server's «no city», not a piece of an address
    .filter((x) => x && x !== "—");
  const zips = pieces.map((x) => x.toLowerCase()).filter((x) => STATE_ZIP.test(x));
  const out: string[] = [];
  const said: string[] = [];
  for (const t of pieces) {
    const key = t.toLowerCase();
    const tail = (end: string) => said.some((s) => ` ${s}`.endsWith(` ${end}`));
    if (said.includes(key) || (STATE_ZIP.test(key) && tail(key)) || zips.some((z) => tail(`${key} ${z}`))) continue;
    said.push(key);
    out.push(t);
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

/**
 * #5331: the server writes «—» where a property has no street or city (the columns are NOT NULL; some of its functions need a property) —
 * it is «no address», never one to show, search or drive to. The state is then the server's guess (the column's default), not an address:
 * it stays in `place` for the form and is out of the town line. The rows are not rewritten. A dash inside a real address stays; «—» as a
 * whole piece between commas is cut out (the client's form wrote the shown line «—, CA 91101» back into the city: what is left of it is
 * the state and the ZIP, not a town).
 */
export function storedAddress(r: { street?: unknown; city?: unknown; state?: unknown; zip?: unknown }): { address: string; city: string; place: { city: string; state?: string; zip?: string } } {
  const real = (x: unknown) => {
    const s = typeof x === "string" ? x.trim() : "";
    const pieces = s.split(",").map((y) => y.trim());
    if (!pieces.includes("—")) return { text: s };
    const text = pieces.filter((y) => y && y !== "—").join(", ");
    const left = /^([A-Za-z]{2})(?:\s+(\d{5}(?:-\d{4})?))?$/.exec(text);
    return left ? { text: "", state: left[1], zip: left[2] } : { text };
  };
  const [street, town] = [real(r.street), real(r.city)];
  const [address, city] = [street.text, town.text];
  const state = real(r.state).text || town.state || street.state || "";
  const zip = real(r.zip).text || town.zip || street.zip || "";
  const stateZip = address || city || zip ? [state, zip].filter(Boolean).join(" ") : "";
  return { address, city: [city, stateZip].filter(Boolean).join(", "), place: { city, state: state || undefined, zip: zip || undefined } };
}

/** #5331: is there an address to make a property of (a state alone is none) */
export const hasAddress = (x: { address?: string; city?: string; zip?: string }): boolean => [x.address, x.city, x.zip].some((v) => !!v?.trim());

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
  if (!hasAddress({ address: p.address, city: p.place ? p.place.city : p.city, zip: p.place?.zip })) return undefined;
  const rest = p.place ? addressRest(p.address || p.place.city, p.place.city, [p.place.state, p.place.zip].filter(Boolean).join(" ")) : addressRest(p.address, p.city);
  return rest || undefined;
}
