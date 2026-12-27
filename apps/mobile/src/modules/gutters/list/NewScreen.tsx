/**
 * «＋ → Новый замер» (#3247, founder 01.12 in #3247; spec 71 §4.2): «Для кого замер?» — the one client picker of the app (a row per client,
 * leads, «Без клиента — черновик», «Новый лид», the search by name, phone, address, company) — then «Для какого адреса замер?» (#5511,
 * founder 26.12: a general contractor gives ten addresses a month): his addresses and «Новый адрес», saved to him; then the canvas of a NEW
 * measurement there. A client with no address — the address form at once (#5331). A lead of a client — the same step (the measurement keeps the
 * lead); a lead without a client has one address, its own: straight to the canvas. One sheet at a time; «‹ Назад» — the step before,
 * closing the picker or the addresses — off this screen, the form closed unsaved — back to where it was opened from.
 * `?customer=<id>` opens on his addresses, `&add=1` — on the new one (the choice on the client's card).
 */
import { useRef, useState } from "react";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useI18n } from "@/i18n";
import { useStore } from "@/data/store";
import { ClientPicker } from "@/features/estimatePickers";
import { AddressRows } from "@/features/client/AddressRows";
import { newProperty, PropertySheet } from "@/features/client/PropertySheets";
import type { Property } from "@/data/types";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Screen } from "@/ui/surfaces";
import { moduleHref } from "../../registry";

type Step = "who" | "place" | "add";
/** whose address is asked: the client, and the lead the measurement is of */
type Who = { customerId: string; leadId?: string };

export default function NewScreen() {
  const { t } = useI18n();
  const { db } = useStore();
  const params = useLocalSearchParams<{ customer?: string; add?: string }>();
  const given = typeof params.customer === "string" && db.customers.some((c) => c.id === params.customer) ? params.customer : null;
  const placesOf = (customerId: string) => db.properties.filter((p) => p.customerId === customerId);
  const first: Step = !given ? "who" : params.add || !placesOf(given).length ? "add" : "place";
  const [step, setStep] = useState<Step | null>(first);
  const [who, setWho] = useState<Who | null>(given ? { customerId: given } : null);
  const [draftPlace, setDraftPlace] = useState<Property | null>(() => (given && first === "add" ? newProperty(given) : null));
  // the step that opens once the sheet of this one is gone; `left` — the canvas (or another screen) opens: a sheet closing now is not «back»
  const after = useRef<Step | null>(null);
  const left = useRef(false);
  const draw = moduleHref("gutters", "draw");
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const go = (href: string) => {
    left.current = true;
    setStep(null);
    router.replace(href as Href);
  };
  const turn = (to: Step) => {
    after.current = to;
    setStep(null);
  };
  const exited = () => {
    const to = after.current;
    after.current = null;
    if (!to || left.current) return;
    if (to === "add" && who) setDraftPlace(newProperty(who.customerId));
    setStep(to);
  };
  const close = () => {
    if (after.current || left.current) return;
    setStep(null);
    // the picker closes BEFORE it says which action was pressed («Новый лид»): only a close with nothing after it is «back»
    queueMicrotask(() => { if (!after.current && !left.current) back(); });
  };
  const toCanvas = (w: Who, propertyId: string) => go(`${draw}?${w.leadId ? `lead=${encodeURIComponent(w.leadId)}&` : ""}property=${encodeURIComponent(propertyId)}`);
  const ask = (w: Who) => {
    setWho(w);
    turn(placesOf(w.customerId).length ? "place" : "add");
  };
  const lead = who?.leadId ? db.leads.find((l) => l.id === who.leadId) : undefined;
  const name = lead?.name ?? db.customers.find((c) => c.id === who?.customerId)?.name;
  const saved = useRef<string | null>(null);
  return (
    <Screen title={t("mod.gutters.list.new")} back={back}>
      <T v="body" tone="mut">{t("mod.gutters.new.hint")}</T>
      <ClientPicker
        visible={step === "who"}
        title={t("mod.gutters.new.for")}
        onClose={close}
        onExited={exited}
        onPickClient={(customerId) => ask({ customerId })}
        onPickLead={(leadId) => {
          // a lead of a client: his addresses (its own is one of them); without a client there is nowhere to keep a second address
          const customerId = db.leads.find((l) => l.id === leadId)?.customerId;
          if (customerId && placesOf(customerId).length) ask({ customerId, leadId });
          else go(`${draw}?lead=${encodeURIComponent(leadId)}`);
        }}
        onDraft={() => go(draw)}
        onNewLead={() => go("/lead/new")}
        onNew={(typed) => go(`/client/edit${typed ? `?name=${encodeURIComponent(typed)}` : ""}`)}
      />
      <Sheet visible={step === "place"} onClose={close} onExited={exited} onBack={given ? undefined : () => turn("who")} height="large" title={t("mod.gutters.start.pick")}>
        {name ? <T v="body" tone="mut">{name}</T> : null}
        {who ? <AddressRows testID="measure" places={placesOf(who.customerId)} onPick={(p) => toCanvas(who, p.id)} onNew={() => turn("add")} /> : null}
      </Sheet>
      <PropertySheet
        value={step === "add" ? draftPlace : null}
        onSaved={(p) => { saved.current = p.id; }}
        onClose={() => {
          // saved — the canvas once the form is gone; closed unsaved — back to his addresses, with none — to the question (or off the screen)
          if (!saved.current && who && !placesOf(who.customerId).length && given) return close();
          setStep(null);
        }}
        onExited={() => {
          const id = saved.current;
          saved.current = null;
          if (left.current || !who) return;
          if (id) return toCanvas(who, id);
          setStep(placesOf(who.customerId).length ? "place" : "who");
        }}
      />
    </Screen>
  );
}
