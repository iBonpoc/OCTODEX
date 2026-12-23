/**
 * Image guard (#5107; the founder, 23.12: «если это снимок экрана … для просмотра и сравнения, зачем их хранить?»): a PR adds no picture or
 * video to git outside the folders where the code or a founder's decision needs it. Screenshots «было / стало», audit and check shots go to
 * a PR / task attachment or a CI artifact (docs/ai/CHECKS.md §12).
 *
 * Only what the PR ADDS is checked (`--no-renames`: a moved picture is an added one); the old files are cleaned up by a list (#5107).
 * BASE_SHA … HEAD_SHA in CI; without BASE_SHA (`npm run check`) the base is `git merge-base HEAD origin/main`.
 */
const { execFileSync } = require("node:child_process");

const PICTURE = /\.(png|jpe?g|gif|webp|avif|bmp|tiff?|heic|mp4|mov|webm)$/i;
const ALLOWED = [
  "apps/mobile/assets/", // the app's own icons and splash
  "apps/mobile/public/", // the site's icons
  "apps/mobile/e2e/visual/ref/", // the visual guard's references (CHECKS §11)
  "design/gorix-ds/", // the design system and its showcase
  "docs/design/", // the founder's decisions on the look
];

/** the added paths that must not be in git */
const decide = (added) => added.filter((p) => PICTURE.test(p) && !ALLOWED.some((dir) => p.startsWith(dir)));

function main() {
  const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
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
  const added = git("diff", "--name-only", "--no-renames", "--diff-filter=A", "-z", `${base}...${process.env.HEAD_SHA || "HEAD"}`).split("\0").filter(Boolean);
  const bad = decide(added);
  if (!bad.length) return console.log("сторож картинок: новых картинок вне разрешённых папок нет");
  for (const p of bad) console.log(`::error file=${p}::картинка вне разрешённых папок: ${p}`);
  console.log(`\nСнимки не коммитим (#5107): приложите к PR или задаче вложением, или отдайте артефактом CI (CHECKS §12).\nРазрешены только: ${ALLOWED.join(", ")}`);
  process.exitCode = 1;
}

module.exports = { decide, ALLOWED };
if (require.main === module) main();
