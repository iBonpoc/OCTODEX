/** Long work that lets the screen live (#3557): a generator run a few milliseconds at a time. */
/** no longer than this without letting the screen live */
const SLICE_MS = 8;
export const rest = () => new Promise<void>((done) => setTimeout(done, 0));

/** the work's answer; undefined — `on` said it is no longer wanted */
export async function inSlices<T>(work: Generator<void, T>, on: () => boolean): Promise<T | undefined> {
  for (let from = Date.now(); on(); ) {
    const r = work.next();
    if (r.done) return r.value;
    if (Date.now() - from >= SLICE_MS) { await rest(); from = Date.now(); }
  }
  return undefined;
}
