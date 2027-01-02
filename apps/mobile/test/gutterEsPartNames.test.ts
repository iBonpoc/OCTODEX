/**
 * Rule 7 (CLAUDE.md): «Названия деталей Gutters в ИНТЕРФЕЙСЕ — английские», but everything the client gets (the estimate's lines, PDF,
 * /p/) is in the client's language. So the module's Spanish interface says «downspout», never «bajante»; the estimate's words — the
 * parts (`pr.p.*`), the works (`pr.w.*`) the starter estimates (`est.tpl.*`), the client's page with the drawing (`photoPage.*`, #5555) — stay Spanish for a Spanish client (#1766; the
 * leader's word 12.12).
 */
import { describe, expect, it } from "vitest";
import { es } from "../src/i18n/es";

const CLIENT = ["mod.gutters.pr.p.", "mod.gutters.pr.w.", "mod.gutters.pr.note.", "mod.gutters.est.tpl.", "mod.gutters.photoPage."];
const d = es as Record<string, string>;

describe("unit:gutterEsPartNames — es: «downspout» in the interface, the client's words in the estimate", () => {
  it("no «bajante» in the module's Spanish interface", () => {
    const bad = Object.entries(d).filter(([k, v]) => k.startsWith("mod.gutters.") && !CLIENT.some((p) => k.startsWith(p)) && /bajante/i.test(v));
    expect(bad).toEqual([]);
  });
  it("the estimate's lines for a Spanish client stay Spanish", () => {
    expect([d["mod.gutters.pr.p.downspout"], d["mod.gutters.pr.p.extension"], d["mod.gutters.pr.w.downspout"], d["mod.gutters.est.tpl.clean.l2"]]).toEqual([
      "Bajante", "Extensión de bajante", "Instalación de bajante", "Limpieza de bajantes",
    ]);
  });
});
