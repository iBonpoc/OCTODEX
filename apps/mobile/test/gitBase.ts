/**
 * What a branch is compared with, for the guards that look at the diff. CI's test job clones without history, so there is no
 * `origin/main`: it fetches the PR's base commit and names it in I18N_BASE (checks.yml). Without this a guard passed silently
 * on every PR (#5402: the design system changed, no journal entry, green). On a PR with nothing to compare with — an error.
 */
import { execFileSync } from "node:child_process";

const git = (cwd: string, args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** the commit to compare with; null — nothing here (a clone without history, not a PR) */
export function baseRef(cwd: string, env: Record<string, string | undefined> = process.env): string | null {
  try {
    if (env.I18N_BASE) return git(cwd, ["rev-parse", "--verify", `${env.I18N_BASE}^{commit}`]);
    return git(cwd, ["merge-base", "HEAD", "origin/main"]);
  } catch {
    if (env.GITHUB_EVENT_NAME === "pull_request") throw new Error("nothing to compare the PR with: set I18N_BASE to its base commit (checks.yml fetches it)");
    return null;
  }
}

/** the files changed since the base, with what is not committed yet; null — see baseRef */
export function changedSince(cwd: string, env: Record<string, string | undefined> = process.env): string[] | null {
  const base = baseRef(cwd, env);
  if (!base) return null;
  return [...git(cwd, ["diff", "--name-only", base]).split("\n"), ...git(cwd, ["ls-files", "--others", "--exclude-standard"]).split("\n")].filter(Boolean);
}
