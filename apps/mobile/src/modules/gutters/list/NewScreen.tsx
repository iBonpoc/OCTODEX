/**
 * «＋ → Новый замер» (#3247, founder 01.12 in #3247; spec 71 §4.2): «Для кого замер?» — the one client picker of the app (a row per client,
 * leads, «Без клиента — черновик», «Новый лид», the search by name, phone, address, company) — then «По какому адресу?» (#5511, founder 26.12:
 * a general contractor gives ten addresses a month): his addresses and «Новый адрес», saved to him; then the canvas of a NEW measurement
 * there. A client with no address — the address form at once (#5331). A lead of a client — the same step, its own address first (the
 * measurement keeps the lead); a lead without a client has one address, its own: straight to the canvas. One sheet at a time; «‹ Назад» — the
 * step before, closing the picker or the addresses — off this screen, the form closed unsaved — back to where it was opened from.
 * `?customer=<id>` / `?lead=<id>` (a card opened it) — his addresses at once; «back» is that card.
 */
import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useI18n } from "@/i18n";
import { useStore } from "@/data/store";
import { ClientPicker } from "@/features/estimatePickers";
import { clientPropertyFor } from "@/features/leads";
import { propertyTitle } from "@/features/properties";
import { AddressRows } from "@/features/client/AddressRows";
import { newProperty, PropertySheet } from "@/features/client/PropertySheets";
import type { Property } from "@/data/types";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Screen } from "@/ui/surfaces";
import { moduleHref } from "../../registry";
import { newMeasurementOf, type NewFor } from "../newMeasurement";

type Step = "who" | "place" | "add";

export default function NewScreen() {
  const { t } = useI18n();
  const { db } = useStore();
  const toast = useToast();
  const params = useLocalSearchParams<{ customer?: string; lead?: string }>();
  const card = params.lead ? `/lead/${params.lead}` : params.customer ? `/client/${params.customer}` : null;
  const placesOf = (customerId: string) => db.properties.filter((p) => p.customerId === customerId);
  /** opened from a card, and the card's client or lead is on the phone (after a reload it may come a moment later) */
  const given = newMeasurementOf(db, params);
  const [step, setStep] = useState<Step | null>(card ? null : "who");
  const [who, setWho] = useState<NewFor | null>(null);
  const [draftPlace, setDraftPlace] = useState<Property | null>(null);
  // the step that opens once the sheet of this one is gone; `left` — the canvas (or another screen) opens: a sheet closing now is not «back»
  const after = useRef<Step | null>(null);
  const left = useRef(false);
  const draw = moduleHref("gutters", "draw");
  const back = () => (router.canGoBack() ? router.back() : router.replace((card ?? "/") as Href));
  const go = (href: string) => {
    left.current = true;
    setStep(null);
    router.replace(href as Href);
  };
  const turn = (to: Step) => {
    after.current = to;
    setStep(null);
  };
  const open = (to: Step, w: NewFor | null = who) => {
    if (to === "add" && w?.customerId) setDraftPlace(newProperty(w.customerId));
    setStep(to);
  };
  const exited = () => {
    const to = after.current;
    after.current = null;
    if (to && !left.current) open(to);
  };
  const close = () => {
    if (after.current || left.current) return;
    setStep(null);
    // the picker closes BEFORE it says which action was pressed («Новый лид»): only a close with nothing after it is «back»
    queueMicrotask(() => { if (!after.current && !left.current) back(); });
  };
  const toCanvas = (w: NewFor, propertyId: string) => go(`${draw}?${w.leadId ? `lead=${encodeURIComponent(w.leadId)}&` : ""}property=${encodeURIComponent(propertyId)}`);
  /** the step after «who»: his addresses, the form when he has none, the canvas when there is nothing to ask (a lead's own address) */
  const next = (w: NewFor): Step | null => {
    setWho(w);
    if (w.customerId && placesOf(w.customerId).length) return "place";
    if (w.leadId) go(`${draw}?lead=${encodeURIComponent(w.leadId)}`);
    return w.leadId ? null : "add";
  };
  const ask = (w: NewFor | null) => {
    const to = w && next(w);
    if (to) turn(to);
  };
  // from a card: once, when its client is here
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current || !given) return;
    begun.current = true;
    const to = next(given);
    if (to) open(to, given);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [given?.customerId, given?.leadId]);
  const lead = who?.leadId ? db.leads.find((l) => l.id === who.leadId) : undefined;
  const name = lead?.name ?? db.customers.find((c) => c.id === who?.customerId)?.name;
  /** the lead's own address among the client's */
  const leadsOwn = lead && who?.customerId ? (placesOf(who.customerId).find((p) => p.id === lead.propertyId) ?? (lead.address ? clientPropertyFor(db, who.customerId, lead) : undefined))?.id : undefined;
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
        onPickLead={(id) => ask(newMeasurementOf(db, { lead: id }))}
        onDraft={() => go(draw)}
        onNewLead={() => go("/lead/new")}
        onNew={(typed) => go(`/client/edit${typed ? `?name=${encodeURIComponent(typed)}` : ""}`)}
      />
      <Sheet visible={step === "place"} onClose={close} onExited={exited} onBack={card ? undefined : () => turn("who")} height="large" title={t("mod.gutters.start.pick")}>
        {name ? <T v="body" tone="mut">{name}</T> : null}
        {who?.customerId ? <AddressRows testID="measure" places={placesOf(who.customerId)} now={leadsOwn} onPick={(p) => toCanvas(who, p.id)} onNew={() => turn("add")} /> : null}
      </Sheet>
      <PropertySheet
        step
        value={step === "add" ? draftPlace : null}
        onSaved={(p) => { saved.current = p.id; }}
        onHad={(p) => {
          saved.current = p.id;
          toast.show(t("mod.gutters.new.had", { place: propertyTitle(p) }));
        }}
        onClose={() => {
          // saved — the canvas once the form is gone; closed unsaved — back to his addresses, with none — to the question (or the card)
          if (!saved.current && card && who?.customerId && !placesOf(who.customerId).length) return close();
          setStep(null);
        }}
        onExited={() => {
          const id = saved.current;
          saved.current = null;
          if (left.current || !who?.customerId) return;
          if (id) return toCanvas(who, id);
          if (placesOf(who.customerId).length) setStep("place");
          else if (!card) setStep("who");
        }}
      />
    </Screen>
  );
}
