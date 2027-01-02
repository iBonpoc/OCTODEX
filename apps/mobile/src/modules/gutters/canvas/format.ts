/** lengths are kept and shown to 1/16″ (founder 11.11: «хранить с точностью до 1/16»); old data is in eighths, which fit */
export const DENOM = 16;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/**
 * A fraction in sixteenths (1–15) in digits, lowest terms: «1/2», «3/8», «3/16»; «» at 0. Digits everywhere (founder 09.12.2026, #3950:
 * «Дроби на рулетке. Ну, пусть будет цифрами»; #3974, DS §11 п.20) — no glyphs ½ ⅜: one record with the length window and the keys.
 * The core has its own copy for the documents (`fracDigits`, `features/estimateDoc.ts`): the module does not import the core.
 */
export const fracLabel = (k16: number): string => {
  const k = Math.round(k16) % DENOM;
  if (k <= 0) return "";
  const g = gcd(k, DENOM);
  return `${k / g}/${DENOM / g}`;
};
/** whole inches and a fraction, a space between: 5 1/2, 5 3/16, 1/2, 3/16, 5 */
const mixed = (whole: number, k16: number) => {
  const f = fracLabel(k16);
  if (!f) return String(whole);
  return whole ? `${whole} ${f}` : f;
};

/** A length in inches as a contractor in the US writes it, to 1/16″: 12′ 6″, 8′, 9″, 8′ 9 1/4″, 8′ 9 3/16″ (rule 7: US formats). */
export function ftIn(inches: number): string {
  const e = Math.max(0, Math.round(inches * DENOM));
  const n = Math.floor(e / DENOM);
  const k = e % DENOM;
  const ft = Math.floor(n / 12);
  const i = n % 12;
  const ins = i || k ? mixed(i, k) : "";
  if (ft === 0) return `${ins || "0"}″`;
  return ins ? `${ft}′ ${ins}″` : `${ft}′`;
}

/** how a gutter's length is shown on the drawing (founder 09.11, chosen in its properties): feet + inches, inches, mm */
/** how a length is typed and shown (founder 09.11: feet + inches + sixteenths, inches, also metres, centimetres, millimetres);
 *  kept in inches to 1/16″ whatever is chosen */
export type LenUnit = "ftin" | "in" | "m" | "cm" | "mm";
export const LEN_UNITS: readonly LenUnit[] = ["ftin", "in", "m", "cm", "mm"];
export const MM_PER_IN = 25.4;
/** millimetres in one of each metric unit */
export const MM_OF: Record<"m" | "cm" | "mm", number> = { m: 1000, cm: 10, mm: 1 };

/**
 * The company's format of every length shown (#1092, founder 12.11: «везде так, как выбрано в настройках»): the typed units
 * (no decimal feet: the founder does not want them). One setting of the module, like the date format; the length is kept in inches to 1/16″ whatever is chosen.
 */
export type LenFormat = LenUnit;
export const LEN_FORMATS: readonly LenFormat[] = ["ftin", "in", "m", "cm", "mm"];
export const isLenFormat = (v: unknown): v is LenFormat => (LEN_FORMATS as readonly unknown[]).includes(v);

/** a length in the format; US notation, the decimal point is «.» in every language (rule 7) */
export function fmtLen(inches: number, unit: LenFormat = "ftin"): string {
  // a thousands separator in millimetres (founder 23.11.2026, #2412): «3,810 mm»
  if (unit === "mm") return `${Math.round(inches * MM_PER_IN).toLocaleString("en-US")} mm`;
  if (unit === "cm") return `${Math.round(inches * MM_PER_IN) / 10} cm`;
  if (unit === "m") return `${Math.round(inches * MM_PER_IN) / 1000} m`;
  if (unit === "in") {
    const e = Math.max(0, Math.round(inches * DENOM));
    return `${mixed(Math.floor(e / DENOM), e % DENOM) || "0"}″`;
  }
  return ftIn(inches);
}


/** before a length that is read off a photo, not measured (#3557): «≈ 24′ 3″» — in a document only; the screen says the number alone (#5707) */
export const ABOUT = "≈\u00a0";
