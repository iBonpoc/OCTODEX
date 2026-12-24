/**
 * Журнал «Дизайн-системы GoRix» — файлом на PR (#3584, остановка 02.12.2026: параллельные PR конфликтовали только на §24).
 * Правила — design/gorix-ds/changelog/README.md:
 * 1) §24 убран из GORIX-DS.md (#5111): история — в git, в документ журнал не возвращается;
 * 2) каждый файл журнала — имя `ГГГГ-ММ-ДД-<задача>-<слово>.md`, заголовок `### `, ссылка `#N`;
 * 3) ветка, меняющая дизайн-систему (GORIX-DS.md или приложение рядом), приносит свой файл журнала (где доступен origin/main).
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.join(__dirname, "../../..");
const DS = path.join(ROOT, "design/gorix-ds/GORIX-DS.md");
const DIR = path.join(ROOT, "design/gorix-ds/changelog");
/** записей в §24: раздел убран (#5111), новые — только файлами */
const FROZEN_ENTRIES = 0;
/** главный файл и приложения: design/gorix-ds/*.md, без changelog/ */
const DS_FILE = /^design\/gorix-ds\/[^/]+\.md$/;
export const NAME = /^\d{4}-\d{2}-\d{2}-\d+-[a-z0-9-]+\.md$/;

/** заголовки записей `### ` в §24 (раздел — до конца файла или до следующего `## `) */
export function journalEntries(md: string): number {
  const start = md.search(/^## 24\. /m);
  if (start < 0) return 0;
  const rest = md.slice(start).split("\n").slice(1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).filter((l) => /^### /.test(l)).length;
}

/** что не так с файлом журнала: пусто — всё верно */
export function entryProblems(name: string, body: string): string[] {
  const out: string[] = [];
  if (!NAME.test(name)) out.push("имя не `ГГГГ-ММ-ДД-<задача>-<слово>.md`");
  if (!/^### \S/.test(body)) out.push("первая строка — не заголовок `### `");
  if (!/#\d+/.test(body)) out.push("нет ссылки на задачу `#N`");
  return out;
}

const git = (cmd: string) => execSync(`git ${cmd}`, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
/** файлы, изменённые веткой относительно origin/main (вместе с незакоммиченными); null — сравнить не с чем */
function changedVsMain(): string[] | null {
  try {
    const base = git("merge-base origin/main HEAD");
    const tracked = git(`diff --name-only ${base}`).split("\n");
    const untracked = git("ls-files --others --exclude-standard").split("\n");
    return [...tracked, ...untracked].filter(Boolean);
  } catch {
    return null;
  }
}

describe("журнал DS — файлом на PR (#3584)", () => {
  it("правила разбора: счёт записей §24 и проверка файла", () => {
    expect(journalEntries("# x\n## 24. Журнал\n### a\n- 1\n### b\n")).toBe(2);
    expect(journalEntries("## 24. Журнал\n### a\n## 25. Другое\n### b\n")).toBe(1);
    expect(entryProblems("2026-12-02-3584-changelog-files.md", "### 1.6x.0 — x (#3584)\n- y")).toEqual([]);
    expect(entryProblems("3584.md", "- y")).toHaveLength(3);
  });

  it("§24 не растёт: новые записи — в design/gorix-ds/changelog/", () => {
    const n = journalEntries(fs.readFileSync(DS, "utf8"));
    expect(n, `в GORIX-DS.md снова есть §24 (${n} записей): запись — файлом в design/gorix-ds/changelog/ (README там)`).toBe(FROZEN_ENTRIES);
  });

  it("каждый файл журнала — верное имя, заголовок и задача", () => {
    const files = fs.readdirSync(DIR).filter((f) => f !== "README.md");
    expect(files.length).toBeGreaterThan(0);
    const bad = files.flatMap((f) => entryProblems(f, fs.readFileSync(path.join(DIR, f), "utf8")).map((p) => `${f}: ${p}`));
    expect(bad).toEqual([]);
  });

  it("ветка, меняющая дизайн-систему, приносит свой файл журнала", () => {
    const changed = changedVsMain();
    if (!changed) return; // нет origin/main (мелкий клон) — проверка на PR в checks
    if (!changed.some((f) => DS_FILE.test(f))) return;
    const entries = changed.filter((f) => f.startsWith("design/gorix-ds/changelog/") && f !== "design/gorix-ds/changelog/README.md");
    expect(entries, "дизайн-система изменена — добавь запись design/gorix-ds/changelog/<дата>-<задача>-<слово>.md").not.toEqual([]);
  });
});
