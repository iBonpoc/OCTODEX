/** Предохранитель моделей (основатель 23.12.2026): помощник или чат без названной модели не запускается. */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const root = join(__dirname, "../../..");
const hook = join(root, ".claude/hooks/require-model.cjs");
const { check } = require(hook) as { check: (c: { tool_name: string; tool_input?: Record<string, unknown> }) => string | null };
const CREATE = "mcp__claude-code-remote__create_session";

describe("модель помощника названа явно", () => {
  it("без модели — отказ", () => {
    expect(check({ tool_name: "Agent", tool_input: { prompt: "x" } })).toContain("Модель не названа");
    expect(check({ tool_name: "Agent", tool_input: { subagent_type: "general-purpose" } })).not.toBeNull();
    expect(check({ tool_name: "Agent", tool_input: { subagent_type: "fork" } })).not.toBeNull();
    expect(check({ tool_name: "Agent", tool_input: { subagent_type: "../agents/code-reviewer" } })).not.toBeNull();
    expect(check({ tool_name: CREATE, tool_input: { prompt: "x" } })).not.toBeNull();
  });

  it("с моделью или ролью, у которой модель записана, — проходит", () => {
    expect(check({ tool_name: "Agent", tool_input: { model: "sonnet" } })).toBeNull();
    expect(check({ tool_name: CREATE, tool_input: { model: "sonnet" } })).toBeNull();
    for (const role of ["design-reviewer", "crm-reviewer", "code-reviewer", "security-check"])
      expect(check({ tool_name: "Agent", tool_input: { subagent_type: role } }), role).toBeNull();
  });

  it("дорогая модель — только с причиной, поиск — на haiku", () => {
    const run = (tool_input: Record<string, unknown>, tool_name = "Agent") => check({ tool_name, tool_input });
    expect(run({ model: "opus", prompt: "экран" })).toContain("без причины");
    expect(run({ model: "claude-opus-5-6", prompt: "экран" }, CREATE)).toContain("без причины");
    expect(run({ model: "fable", prompt: "Модель: fable — хочется" })).toContain("без причины");
    expect(run({ subagent_type: "fork", prompt: "x" })).toContain("без причины");
    expect(run({ subagent_type: "crm-reviewer", model: "opus", prompt: "x" })).toContain("без причины");
    for (const why of ["деньги", "миграция", "чертёж 3D", "этап 0", "не справился sonnet", "слово основателя"])
      expect(run({ model: "opus", prompt: `Задача.\nМодель: opus — ${why}` }), why).toBeNull();
    expect(run({ subagent_type: "security-check", model: "opus", prompt: "x" })).toBeNull();
    expect(run({ subagent_type: "Explore", model: "sonnet", prompt: "x" })).toContain("haiku");
    expect(run({ subagent_type: "Explore", model: "haiku", prompt: "x" })).toBeNull();
  });

  it("подключён в настройках и отвечает отказом при запуске", () => {
    const { hooks } = JSON.parse(readFileSync(join(root, ".claude/settings.json"), "utf8"));
    const entry = hooks.PreToolUse.find((h: { matcher: string }) => h.matcher === `Agent|${CREATE}`);
    const run = (tool_input: object) =>
      spawnSync("sh", ["-c", entry.hooks[0].command], {
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
        input: JSON.stringify({ tool_name: "Agent", tool_input }),
        encoding: "utf8",
      });
    expect(JSON.parse(run({ prompt: "x" }).stdout).hookSpecificOutput.permissionDecision).toBe("deny");
    expect(run({ model: "haiku" }).stdout).toBe("");
  });
});
