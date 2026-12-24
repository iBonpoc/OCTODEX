/**
 * Image guard (#5107; the founder, 23.12: «если это снимок экрана … для просмотра и сравнения, зачем их хранить?»): a PR adds no picture or
 * video to git outside the folders where the code or a founder's decision needs it. Screenshots «было / стало», audit and check shots go to
 * a PR / task attachment or a CI artifact (docs/ai/CHECKS.md §12).
 *
 * Only what the PR ADDS is checked (`--no-renames`: a moved picture is an added one); the old files are cleaned up by a list (#5107).
 * `docs/design/approved/<task>/` holds only the pictures the founder accepted: webp/jpg, at most 300 KB, linked from the DS or a spec.
 * BASE_SHA … HEAD_SHA in CI; without BASE_SHA (`npm run check`) the base is `git merge-base HEAD origin/main`.
 */
const { execFileSync } = require("node:child_process");

const PICTURE = /\.(png|jpe?g|gif|webp|avif|bmp|tiff?|heic|mp4|mov|webm)$/i;
const ALLOWED = [
  "apps/mobile/assets/", // the app's own icons and splash
  "apps/mobile/public/", // the site's icons
  "apps/mobile/e2e/visual/ref/", // the visual guard's references (CHECKS §11)
  "design/gorix-ds/", // the design system and its showcase
  "docs/design/approved/", // pictures the founder accepted (rules below)
];
const APPROVED = "docs/design/approved/";
const MAX_APPROVED = 300 * 1024;

/** the added paths that must not be in git */
const decide = (added) => added.filter((p) => PICTURE.test(p) && !ALLOWED.some((dir) => p.startsWith(dir)));

/** where a link to an accepted picture counts: the design system and the specs */
const LINKS_FROM = /^(design\/gorix-ds\/[^/]+\.md|docs\/specs\/.+\.md|docs\/design\/.*SPEC\.md)$/;

/** what is wrong with the pictures added to approved/: `texts` are the DS and spec documents */
function approvedProblems(added, sizeOf, texts) {
  return added
    .filter((p) => p.startsWith(APPROVED) && PICTURE.test(p))
    .flatMap((p) => {
      const tail = p.slice(APPROVED.length);
      const out = [];
      if (!/^\d+\//.test(tail)) out.push(`${p}: нужна папка с номером задачи — ${APPROVED}<номер задачи>/`);
      if (!/\.(webp|jpe?g)$/i.test(p)) out.push(`${p}: только webp или jpg`);
      if (sizeOf(p) > MAX_APPROVED) out.push(`${p}: больше 300 КБ — сожмите`);
      if (!texts.some((t) => t.includes(`approved/${tail}`))) out.push(`${p}: нет ссылки из дизайн-системы или спеки`);
      return out;
    });
}

function main() {
  const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  let base = process.env.BASE_SHA;
  if (!base) {
    try {
      base = git("merge-base", "HEAD", "origin/main").trim();
    } catch {
      if (process.env.CI) throw new Error("сторож картинок: нет ни BASE_SHA, ни origin/main");
      console.log("⚠ сторож картинок пропущен: нет origin/main (git fetch origin main — и снова npm run check)");
      return;
    }
  }
  // -z: names with Cyrillic or spaces come as they are, not quoted
  const head = process.env.HEAD_SHA || "HEAD";
  const added = git("diff", "--name-only", "--no-renames", "--diff-filter=A", "-z", `${base}...${head}`).split("\0").filter(Boolean);
  const bad = decide(added);
  // a swapped picture is checked like a new one: the limit is on the file, not on the first commit of it
  const changed = git("diff", "--name-only", "--no-renames", "--diff-filter=AMT", "-z", `${base}...${head}`).split("\0").filter((p) => p.startsWith(APPROVED) && PICTURE.test(p));
  const approved = changed.length > 0;
  const texts = approved
    ? git("ls-tree", "-r", "--name-only", "-z", head).split("\0").filter((f) => LINKS_FROM.test(f)).map((f) => git("show", `${head}:${f}`))
    : [];
  const wrong = approvedProblems(changed, (p) => Number(git("cat-file", "-s", `${head}:${p}`)), texts);
  if (!bad.length && !wrong.length) return console.log("сторож картинок: новые картинки в порядке");
  for (const p of bad) console.log(`::error file=${p}::картинка вне разрешённых папок: ${p}`);
  for (const w of wrong) console.log(`::error::${w}`);
  console.log(`\nСнимки не коммитим (#5107): приложите к PR или задаче вложением, или отдайте артефактом CI (CHECKS §12).\nРазрешены только: ${ALLOWED.join(", ")}`);
  process.exitCode = 1;
}

module.exports = { decide, approvedProblems, ALLOWED, MAX_APPROVED };
if (require.main === module) main();
