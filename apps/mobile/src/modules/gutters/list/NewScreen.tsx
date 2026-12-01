/**
 * «＋ → Новый замер» (#3247, founder 01.12 in #3247; spec 71 §4.2): «Для кого замер?» first — the one client picker of the app
 * (clients by address, leads, «Без клиента — черновик», «Новый лид», the search by name, phone, address, company). A pick opens a NEW
 * measurement on the canvas for that address or lead; «Без клиента» — a draft linked later; closing the picker goes back.
 */
import { useRef, useState } from "react";
import { router, type Href } from "expo-router";
import { useI18n } from "@/i18n";
import { ClientPicker } from "@/features/estimatePickers";
import { T } from "@/ui/primitives";
import { Screen } from "@/ui/surfaces";
import { moduleHref } from "../../registry";

export default function NewScreen() {
  const { t } = useI18n();
  const [open, setOpen] = useState(true);
  // where a pick goes: the picker closing after a pick is not «back»
  const next = useRef<string | null>(null);
  const draw = moduleHref("gutters", "draw");
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const go = (href: string) => {
    next.current = href;
    setOpen(false);
    router.replace(href as Href);
  };
  return (
    <Screen title={t("mod.gutters.list.new")} back={back}>
      <T v="body" tone="mut">{t("mod.gutters.new.hint")}</T>
      <ClientPicker
        visible={open}
        title={t("mod.gutters.new.for")}
        onClose={() => {
          setOpen(false);
          if (!next.current) back();
        }}
        onPick={(_c, propertyId) => go(`${draw}?property=${encodeURIComponent(propertyId)}`)}
        onPickLead={(leadId) => go(`${draw}?lead=${encodeURIComponent(leadId)}`)}
        onDraft={() => go(draw)}
        onNewLead={() => go("/lead/new")}
        onNew={(typed) => go(`/client/edit${typed ? `?name=${encodeURIComponent(typed)}` : ""}`)}
      />
    </Screen>
  );
}
