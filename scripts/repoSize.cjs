/**
 * Monthly «what has grown» report (#5107, item 6): the size of the tree by folder and the largest files added in the last month.
 * Prints markdown; .github/workflows/repo-size.yml puts it into the job summary. Changes nothing and never fails on a big size.
 */
const { execFileSync } = require("node:child_process");

const DAYS = 31;
const mb = (n) => (n / 1024 / 1024).toFixed(1);
/** `apps/mobile/src/x.ts` → `apps/mobile`, `README.md` → `(корень)` */
const folder = (p) => (p.includes("/") ? p.split("/").slice(0, -1).slice(0, 2).join("/") : "(корень)");

/** files: {path, size}[] of HEAD; added: paths that appeared in the period */
function report(files, added) {
  const by = new Map();
  for (const f of files) {
    const row = by.get(folder(f.path)) ?? { n: 0, size: 0 };
    by.set(folder(f.path), { n: row.n + 1, size: row.size + f.size });
  }
  const fresh = new Set(added);
  const big = files.filter((f) => fresh.has(f.path)).sort((a, b) => b.size - a.size).slice(0, 20);
  const total = files.reduce((s, f) => s + f.size, 0);
  return [
    "## Что выросло в репозитории",
    `Всего ${files.length} файлов, ${mb(total)} МБ.`,
    "",
    "| Папка | Файлов | МБ |",
    "|---|---|---|",
    ...[...by].sort((a, b) => b[1].size - a[1].size).slice(0, 25).map(([d, r]) => `| ${d} | ${r.n} | ${mb(r.size)} |`),
    "",
    `### Крупнейшие новые файлы за ${DAYS} день`,
    ...(big.length ? big.map((f) => `- ${mb(f.size)} МБ — \`${f.path}\``) : ["- новых нет"]),
  ].join("\n");
}

function main() {
  const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const files = git("ls-tree", "-r", "-l", "-z", "HEAD")
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const [meta, path] = line.split("\t");
      return { path, size: Number(meta.trim().split(/\s+/)[3]) || 0 };
    });
  const added = git("log", `--since=${DAYS} days ago`, "--no-renames", "--diff-filter=A", "--name-only", "--format=", "-z")
    .split("\0")
    .map((p) => p.trim())
    .filter(Boolean);
  console.log(report(files, added));
}

module.exports = { report, folder };
if (require.main === module) main();
