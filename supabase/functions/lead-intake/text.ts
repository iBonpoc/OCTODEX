/** a text field: a string (or a number), control characters out, trimmed, cut; anything else → absent */
export function field(v: unknown, max: number): string | undefined {
  if (typeof v === "number" && Number.isFinite(v)) v = String(v);
  if (typeof v !== "string") return undefined;
  // control (C0, DEL, C1), bidi overrides and zero-width characters out: a name never flips or hides the text around it
  // eslint-disable-next-line no-control-regex, no-misleading-character-class
  const s = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, max)
    // half an emoji (the cut, or sent so) out: Postgres takes no such text, the whole request would be lost
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "");
  return s || undefined;
}
