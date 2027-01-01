/**
 * Which specs each part of a run takes (#5610): parts are equal by TIME, not by count. e2e/specTimes.json holds the measured
 * seconds of one run of a spec (the average over the views of the «✓ spec (12.3s)» lines of a full matrix); a spec that is not
 * there yet gets the average. The longest spec goes first, into the part that is lightest so far; the same list gives the same
 * parts in every job. Refresh the file when the parts drift apart — a stale time costs minutes, never a spec.
 */
const TIMES = require("./specTimes.json");

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const average = (times) => {
  const known = Object.values(times);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
};

/** seconds of one run of `file` */
function timeOf(file, times = TIMES) {
  return times[file] ?? average(times);
}

/** `files` in `n` parts: every file in exactly one, each part in name order */
function split(files, n, times = TIMES) {
  const mean = average(times);
  const time = (file) => times[file] ?? mean;
  const parts = Array.from({ length: n }, () => ({ sum: 0, files: [] }));
  for (const file of [...files].sort((a, b) => time(b) - time(a) || byName(a, b))) {
    const part = parts.reduce((best, p) => (p.sum < best.sum ? p : best));
    part.files.push(file);
    part.sum += time(file);
  }
  return parts.map((p) => p.files.sort(byName));
}

module.exports = { timeOf, split };
