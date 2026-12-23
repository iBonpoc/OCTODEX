#!/usr/bin/env node
// Предохранитель (основатель 23.12.2026: «Как сделать так, чтобы ты не допускал таких ошибок?»):
// помощник или чат без явно названной модели наследует дорогую модель родителя. Такой запуск отклоняется.
// Роли из .claude/agents/*.md, где модель записана в шапке, проходят без неё.
const fs = require("fs");
const path = require("path");

function roleHasModel(type) {
  if (!/^[\w-]+$/.test(type || "")) return false;
  try {
    const text = fs.readFileSync(path.join(__dirname, "..", "agents", `${type}.md`), "utf8");
    const head = text.split(/^---\s*$/m)[1] || "";
    return /^model:\s*(opus|sonnet|haiku|fable|claude-\S+)\s*$/m.test(head);
  } catch {
    return false;
  }
}

function check({ tool_name: tool, tool_input: input = {} }) {
  if (input.model) return null;
  if (tool === "Agent" && roleHasModel(input.subagent_type)) return null;
  return (
    "Модель не названа — запуск отклонён. Повтори с model: haiku — простой поиск и статусы; " +
    "sonnet — экраны, тексты, анимации, документы, ревью вида и CRM; " +
    "opus — только деньги, данные, права, миграции и их ревью (CLAUDE.md «Модели и расход»)."
  );
}

module.exports = { check };

if (require.main === module) {
  const reason = check(JSON.parse(fs.readFileSync(0, "utf8")));
  if (reason) {
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: reason,
        },
      }),
    );
  }
}
