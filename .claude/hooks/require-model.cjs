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

// Дорогая модель — только с названной причиной (основатель 24.12.2026; docs/ai/MODELS.md).
const REASON =
  /(?:^|\n)\s*Модель:[^\n]*—\s*(деньги|данные|права|миграция|черт[её]ж|этап 0|проверка этапа|не справился \S+|слово основателя)/i;

function check({ tool_name: tool, tool_input: input = {} }) {
  const role = tool === "Agent" ? input.subagent_type : undefined;
  if (!input.model && role !== "fork") {
    if (roleHasModel(role)) return null;
    return (
      "Модель не названа — запуск отклонён. Повтори с model: haiku — поиск, статусы, логи; " +
      "sonnet — экраны, тексты, тесты, документы, ресерч, ревью вида и CRM; " +
      "opus — деньги, данные, права, миграции, этап 0, чертёж Gutters (docs/ai/MODELS.md)."
    );
  }
  if (REASON.test(input.prompt || "")) return null;
  if (role === "fork" || /opus|fable/i.test(input.model))
    return role === "security-check"
      ? null
      : "Дорогая модель без причины — запуск отклонён. Возьми sonnet или haiku; если задача правда для неё, " +
          "добавь в prompt строку «Модель: opus — деньги» (причины: деньги, данные, права, миграция, чертёж, " +
          "этап 0, проверка этапа, не справился sonnet, слово основателя; docs/ai/MODELS.md).";
  if (role === "Explore" && !/haiku/i.test(input.model))
    return "Поиск (Explore) — на haiku; другая модель — со строкой «Модель: sonnet — причина» (docs/ai/MODELS.md).";
  return null;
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
