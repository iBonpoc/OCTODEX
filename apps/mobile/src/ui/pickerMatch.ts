/** #3247: the search of PickerSheet (DS А3) — pure, unit-tested. */

/** the search of the picker: the words shown and hidden, case-free; from 3 digits typed — the phone's digits, any part */
export function pickMatches(hay: string, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  if (hay.toLowerCase().includes(needle)) return true;
  const digits = needle.replace(/\D/g, "");
  return digits.length >= 3 && digits.length === needle.replace(/[\s()+\-.]/g, "").length && hay.replace(/\D/g, "").includes(digits);
}
