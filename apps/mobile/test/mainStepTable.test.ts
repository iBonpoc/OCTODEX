/**
 * #3292 (Ш-1, #3985): the guard «object × status → main button» — DS §12.3 «Карточка объекта», the table under «Главный шаг».
 * Every row of the table has its place in the code here: which step function or screen gives the step, and which i18n key its
 * button says. The test reads the table out of GORIX-DS.md and checks:
 *  1) every row has its place here (a new row without code — red), and no place is left without its row;
 *  2) the step functions give the step for the status (lead, visit, client);
 *  3) the key stands in its screen's source;
 *  4) the button's words (RU) are the table's words — or the row is in GAPS, the known differences between the table and the
 *     code, each waiting for the leader's word. GAPS only shrinks: a gap that is gone (the code or the table fixed) must leave it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ru } from "../src/i18n/ru";
import { nextStep as leadNextStep } from "../src/features/leads";
import { nextStep as visitNextStep } from "../src/features/schedule";
import type { Lead } from "../src/data/types";

const ROOT = join(__dirname, "../../..");
const DS = readFileSync(join(ROOT, "design/gorix-ds/GORIX-DS.md"), "utf8");
const src = (f: string) => readFileSync(join(__dirname, "../src", f), "utf8");
const say = (k: string) => (ru as Record<string, string>)[k];

/** the table's rows: [object and status, main button, second button | undefined] */
export function tableRows(md: string): { row: string; main: string; second?: string }[] {
  const at = md.indexOf("| Объект и статус | Кнопка (вторая) |");
  if (at < 0) return [];
  const lines = md.slice(at).split("\n").slice(2);
  const out: { row: string; main: string; second?: string }[] = [];
  for (const line of lines) {
    if (!line.startsWith("|")) break;
    const [row = "", cell = ""] = line.split("|").slice(1, 3).map((s) => s.trim());
    const m = /^(.*?)\s*\(вторая:\s*(.*?)\)/.exec(cell);
    // «Выставить остаток (с выбором срока)»: the brackets explain, they are not the button's words
    out.push(m ? { row, main: m[1]!.trim(), second: m[2]!.trim() } : { row, main: cell.split(" — ")[0]!.replace(/\s*\(.*\)$/, "").trim() });
  }
  return out;
}

/** the words of a button: «Принять оплату · {amount}» → «Принять оплату» */
export const words = (s: string) => s.replace(/\s*·\s*\{[^}]+\}/g, "").replace(/\s*\{[^}]+\}/g, "").trim();

type Btn = { key: string; file: string };
/** where each row lives in the code */
const PLACES: Record<string, { main?: Btn; second?: Btn; note?: string }> = {
  "Лид новый": { main: { key: "inbox.reply", file: "features/lead/LeadCard.tsx" }, second: { key: "lead.next.book", file: "features/lead/LeadSheets.tsx" } },
  // the card says «Что дальше?» and opens the sheet: «Записать на оценку» (main) · «Создать смету» (second)
  "Лид на связи": { main: { key: "lead.next.title", file: "features/lead/LeadCard.tsx" }, second: { key: "lead.next.estimate", file: "features/lead/LeadSheets.tsx" } },
  "Лид: осмотр прошёл, сметы нет": { main: { key: "lead.makeEstimate", file: "features/lead/LeadCard.tsx" } },
  Клиент: { main: { key: "est.new", file: "features/client/ClientCard.tsx" } },
  "Смета — черновик": { main: { key: "ue.send", file: "features/EstimateCard.tsx" } },
  "Смета отправлена": { main: { key: "proto.est.main.remind", file: "features/EstimateCard.tsx" }, second: { key: "est.view.sendAgain", file: "features/EstimateCard.tsx" } },
  "Смета подписана клиентом": { main: { key: "est.countersign.sign", file: "features/EstimateCard.tsx" } },
  "Смета подписана, у работы нет даты": { main: { key: "sch.title", file: "features/EstimateCard.tsx" } },
  "Счёт не оплачен": { main: { key: "proto.money.main.pay", file: "features/invoice/InvoiceCard.tsx" }, second: { key: "proto.money.main.send", file: "features/invoice/InvoiceCard.tsx" } },
  Выезд: { note: "the step by `schedule.nextStep` (step.en_route, step.on_site, …) — checked below" },
  "Работа выполнена, остаток не выставлен": { main: { key: "inv.billBalance", file: "features/ContractStatement.tsx" } },
};
/** a row that only points elsewhere (П1 of the main-path spec): no button of its own */
const REFERENCE = /^Остальные статусы/;

/**
 * The table and the code differ here today — reported to the leader (#3292), waiting for the word: change the code or the table.
 * `${row} · main|second` → what the code says.
 */
const GAPS: Record<string, string> = {
  "Лид новый · second": "Записать на оценку",
  "Лид на связи · main": "Что дальше?",
  "Лид: осмотр прошёл, сметы нет · main": "Составить смету",
  "Клиент · main": "Новая смета",
  "Смета — черновик · main": "Отправить клиенту",
  "Смета — черновик · second": "(нет: подпись на месте — раздел «Подпись», не кнопка)",
  "Смета отправлена · main": "Напомнить",
  "Счёт не оплачен · second": "Отправить клиенту",
};

const rows = tableRows(DS);

describe("DS §12.3 «объект × статус → главная кнопка» (#3292)", () => {
  it("the table is read (the guard is not idle)", () => {
    expect(rows.length).toBeGreaterThanOrEqual(12);
  });

  it("every row has its place in the code, and every place its row", () => {
    const named = rows.filter((r) => !REFERENCE.test(r.row)).map((r) => r.row);
    expect(named.filter((r) => !PLACES[r])).toEqual([]);
    expect(Object.keys(PLACES).filter((p) => !named.includes(p))).toEqual([]);
  });

  it("the key stands in its screen", () => {
    const missing: string[] = [];
    for (const [row, p] of Object.entries(PLACES))
      for (const b of [p.main, p.second]) if (b && (!say(b.key) || !src(b.file).includes(`"${b.key}"`))) missing.push(`${row}: ${b.key} in ${b.file}`);
    expect(missing).toEqual([]);
  });

  it("the button says the table's words — or the row is a known gap (GAPS only shrinks)", () => {
    const differs: Record<string, string> = {};
    for (const r of rows) {
      const p = PLACES[r.row];
      // «Выезд»: «текущий шаг: …» — the step function is checked below, not one button
      if (!p || p.note) continue;
      for (const [slot, want] of [["main", r.main], ["second", r.second]] as const) {
        if (!want) continue;
        const b = p[slot];
        const got = b ? words(say(b.key) ?? "") : GAPS[`${r.row} · ${slot}`] ?? "(нет)";
        if (b ? !got.startsWith(want) : true) differs[`${r.row} · ${slot}`] = got;
      }
    }
    expect(differs).toEqual(GAPS);
  });

  it("the lead's step by status (features/leads nextStep)", () => {
    const lead = (status: string) => ({ status }) as unknown as Lead;
    expect(leadNextStep(lead("new"))).toBe("reply");
    expect(leadNextStep(lead("replied"))).toBe("book");
    expect(leadNextStep(lead("booked"))).toBe("estimate");
  });

  it("the visit's step goes on: «Я в пути», then «На месте» (features/schedule nextStep)", () => {
    expect(visitNextStep({ step: "scheduled", kind: "work" } as never)).toBe("en_route");
    expect(visitNextStep({ step: "en_route", kind: "work" } as never)).toBe("on_site");
    expect(words(say("step.en_route")!)).toBe("Я в пути");
    expect(words(say("step.on_site")!)).toBe("На месте");
  });
});

describe("the guard itself", () => {
  it("a new row without code is red; a row with a second button is split", () => {
    const md = "| Объект и статус | Кнопка (вторая) |\n|---|---|\n| Заказ новый | Отправить поставщику (вторая: Удалить) |\n\n";
    expect(tableRows(md)).toEqual([{ row: "Заказ новый", main: "Отправить поставщику", second: "Удалить" }]);
    expect(PLACES["Заказ новый"]).toBeUndefined();
  });
  it("words drop the figures", () => {
    expect(words("Принять оплату · {amount}")).toBe("Принять оплату");
    expect(words("Выставить остаток {amount}")).toBe("Выставить остаток");
  });
});
