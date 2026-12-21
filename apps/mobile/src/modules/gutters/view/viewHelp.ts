/**
 * #4925 (founder #5014: «?» на всех экранах; DS Б7, rule 33): the measurement's «?» in four parts — where I am · what for · what to do ·
 * «Где настроить» (the module's prices). A tech does not set prices (the module hides «Цены» from him, module.ts): his «?» says the
 * office does them and has no link (crm-review #4925). Pure — the screen and the unit test read it.
 */
import type { Href } from "expo-router";
import type { DictKey } from "@/i18n";
import { moduleHref } from "@/modules/registry";

type Tr = (key: DictKey) => string;
export type ViewHelp = string | { body: string; to: { href: Href; label: string } };

export function viewHelp(t: Tr, role: string): ViewHelp {
  if (role === "tech") return t("mod.gutters.view.helpTech");
  return { body: t("mod.gutters.view.help"), to: { href: moduleHref("gutters", "prices") as Href, label: t("mod.gutters.view.helpTo") } };
}
