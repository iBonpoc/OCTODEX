import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { es } from "@/i18n/es";
import { ru } from "@/i18n/ru";

/** #5481: the description's hint is the field's name; the words under «from measurement» are one short line and name no button */
describe("the open estimate line's words", () => {
  it("the description's hint", () => {
    expect([ru["est2.row.descHint"], en["est2.row.descHint"], es["est2.row.descHint"]]).toEqual(["Описание для клиента", "Description for the client", "Descripción para el cliente"]);
  });
  it("the measurement's hint is one line", () => {
    for (const d of [ru, en, es]) {
      expect(d["ue.src.hint"].length).toBeLessThanOrEqual(44);
      expect(d["ue.src.hint"]).not.toMatch(/«|»/);
    }
  });
});
