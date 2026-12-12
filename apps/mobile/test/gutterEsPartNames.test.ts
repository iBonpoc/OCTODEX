/**
 * Rule 7 (CLAUDE.md: «Названия деталей Gutters в интерфейсе — английские»): the Spanish strings of the module call the part «downspout»,
 * as ru and en do — never «bajante» (the leader's word 12.12, #3995 follow-up).
 */
import { describe, expect, it } from "vitest";
import { es } from "../src/i18n/es";

describe("unit:gutterEsPartNames — es says «downspout» (rule 7)", () => {
  it("no «bajante» in the module's Spanish strings", () => {
    const bad = Object.entries(es as Record<string, string>).filter(([k, v]) => k.startsWith("mod.gutters.") && /bajante/i.test(v));
    expect(bad).toEqual([]);
  });
  it("the price list's part names are the English ones", () => {
    const d = es as Record<string, string>;
    expect([d["mod.gutters.pr.p.downspout"], d["mod.gutters.pr.p.extension"], d["mod.gutters.pr.p.ds_strap"]]).toEqual(["Downspout", "Downspout Extension", "Downspout Band"]);
  });
});
