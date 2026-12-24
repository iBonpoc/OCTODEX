/** #4841 PR 2 (черновик для картинки): «Сменить клиента» — who (the shared picker), then what goes along, one button; «‹» — back to the list. */
import { useMemo, useRef, useState } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Customer, Lead } from "@/data/types";
import { leadMoveBlock, type LeadMoveBlock, type LeadMoveTo } from "@/data/leadMove";
import { NO_UNDO } from "@/data/undo";
import { leadPeopleOf, phonesOfPeople } from "@/data/people";
import { joinAddress } from "@/features/addressLine";
import { leadOfProspect } from "@/features/clients";
import { clientMatch, clientPropertyFor } from "@/features/leads";
import { REJECT_REASONS } from "@/data/outboxRejected";
import { matchSigns } from "./matchQuestion";
import { useI18n } from "@/i18n";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { PickerSheet } from "@/ui/pickerSheet";
import { T } from "@/ui/primitives";

export function MoveClientSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { db } = store;
  const { t, day, money } = useI18n();
  const toast = useToast();
  const [to, setTo] = useState<LeadMoveTo | undefined>(undefined);
  const [next, setNext] = useState<LeadMoveTo | undefined>(undefined);
  const picked = useRef(false);
  const from = db.customers.find((c) => c.id === l.customerId);
  const estimates = db.estimates.filter((e) => e.leadId === l.id);
  const visits = db.visits.filter((v) => v.leadId === l.id && !v.closed);
  const goes = estimates.length + visits.length > 0;
  const people = leadPeopleOf(l);
  const placeOf = (c: Customer) => { const p = clientPropertyFor(db, c.id, l) ?? db.properties.find((x) => x.customerId === c.id); return p ? joinAddress(p.address, p.city) : undefined; };
  // everyone but the present one: who looks like this lead first, with why; the marked ones too — or a second card would be made for them
  const items = useMemo(() => {
    const m = clientMatch(db, { names: [l.name], phones: phonesOfPeople(people), emails: people.flatMap((p) => p.emails.map((e) => e.address)), address: l.address, city: l.city, zip: l.zip }, l.customerId ? [l.customerId] : []);
    const like = [...m.strong, ...m.both, ...m.hints].slice(0, 5);
    const row = (c: Customer, why?: string) => ({
      key: c.id, label: c.name, match: c.phone,
      subtitle: [why, leadOfProspect(db, c) ? t("pick.lead") : c.status === "do_not_service" ? t("client.st.doNotService") : c.status === "archived" ? t("client.st.archived") : undefined, placeOf(c) ?? c.phone].filter(Boolean).join(" · "),
      ...(why ? { group: "Похожие на этого лида" } : {}),
    });
    return [...like.map((f) => row(f.customer, matchSigns(f, t))), ...db.customers.filter((c) => c.id !== l.customerId && !c.mergedIntoId && !like.some((f) => f.customer.id === c.id)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => row(c))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, l, t]);
  const target = to && to !== "new" ? db.customers.find((c) => c.id === to.customerId) : undefined;
  // a reason that holds for every client — said at once; one of the chosen client — over him
  const always = leadMoveBlock(db, l, "new");
  const block = always ?? (to !== undefined ? leadMoveBlock(db, l, to) : null);
  const close = () => { setTo(undefined); onClose(); };
  const choose = (x: LeadMoveTo) => { picked.current = true; setNext(x); };
  const go = (href: string) => () => { close(); router.push(href as never); };
  const seen = estimates.find((e) => e.status !== "draft" || e.lastSentAt || e.sentAt) ?? estimates[0];
  const job = db.jobs.find((j) => estimates.some((e) => e.id === j.estimateId)) ?? db.jobs.find((j) => visits.some((v) => v.jobId === j.id));
  const started = db.visits.find((v) => v.leadId === l.id && v.step !== "scheduled");
  const other = estimates.find((e) => e.customerId !== l.customerId);
  const fix = (b: LeadMoveBlock) =>
    b === "lead_estimate_other_client" && other ? { label: `Открыть ${other.number ?? "смету"}`, onPress: go(`/estimate/${other.id}`) }
      : b === "lead_estimate_sent" && seen ? { label: `Открыть ${seen.number ?? "смету"}`, onPress: go(`/estimate/${seen.id}`) }
      : b === "lead_client_made_here" && from ? { label: "Открыть клиента", onPress: go(`/client/${from.id}`) }
        : b === "lead_has_job" && job ? { label: "Открыть работу", onPress: go(`/job/${job.id}`) }
          : b === "lead_visit_started" && started ? { label: "Открыть выезд", onPress: go(`/visit/${started.id}`) }
            : b === "lead_client_no_service" ? { label: "Выбрать другого", onPress: () => setTo(undefined) }
              : null;
  const place = target ? clientPropertyFor(db, target.id, l) : undefined;
  const address = joinAddress(l.address, l.city);
  const newAddress = !place && address ? `Новый адрес: ${address}` : undefined;
  const tax = !!target && !!from && !!target.taxExempt !== !!from.taxExempt && estimates.length > 0;
  const solution = block ? fix(block) : null;
  return (
    <>
      <PickerSheet<string> visible={visible && !always && to === undefined && next === undefined} title="Чей это лид?" note={`Сейчас: ${from?.name ?? "—"}`} testID="lead-move-pick" value={null} items={items}
        actions={[{ key: "new", label: t("clients.new"), icon: "users", testID: "lead-move-new" }, ...(goes ? [] : [{ key: "none", label: "Без клиента", icon: "unlink" as const, testID: "lead-move-none" }])]}
        onAction={(k) => choose(k === "new" ? "new" : null)} onSelect={(id) => choose({ customerId: id })}
        onClose={() => { if (!picked.current) close(); }} onExited={() => { picked.current = false; if (next !== undefined) { setTo(next); setNext(undefined); } }} />
      <Sheet visible={visible && !!block} onClose={close} title="Клиента сменить нельзя">
        <View style={{ gap: space[4] }} testID="lead-move-stop">
          <T v="body">{block ? t(REJECT_REASONS[block]) : ""}</T>
          <ButtonPair main={solution ?? { label: "Понятно", onPress: close }} second={solution ? { label: "Закрыть", variant: "secondary", onPress: close } : null} />
        </View>
      </Sheet>
      <Sheet visible={visible && to !== undefined && !block} onClose={close} onBack={() => setTo(undefined)} title={to === null ? "Оставить без клиента?" : "Сменить клиента?"}>
        <View style={{ gap: space[4] }} testID="lead-move-confirm">
          {to !== null ? (
            <ListGroup title={to === "new" ? "Новый клиент" : "Лид перейдёт к"}>
              <GroupRow testID="lead-move-to" lead={{ icon: "user" }} title={target?.name ?? l.name} subtitle={[target?.phone ?? l.phone, place ? joinAddress(place.address, place.city) : newAddress].filter(Boolean).join(" · ")}
                extra={target?.status === "archived" ? "Вернётся из архива" : to === "new" ? "Карточка создаётся из лида. Позже её можно только объединить" : undefined} whole />
            </ListGroup>
          ) : null}
          {goes ? (
            <ListGroup title="Перейдёт вместе с лидом" note={estimates.length ? "Номер сметы прежний. Прежняя ссылка на неё перестанет работать." : undefined} testID="lead-move-goes">
              {estimates.map((e) => <GroupRow key={e.id} testID={`lead-move-est-${e.id}`} lead={{ icon: "estimate" }} title={`Смета ${e.number ?? ""}`} subtitle={money(e.totalCents)} extra={tax ? "Налог у клиентов разный — проверьте его в смете" : undefined} status={{ status: "neutral", label: t("st.draft") }} />)}
              {visits.map((v) => <GroupRow key={v.id} testID={`lead-move-visit-${v.id}`} lead={{ icon: "calendar" }} title={`${t("st.inspection")} ${day(v.start)}`} subtitle="Сообщите время новому клиенту" />)}
            </ListGroup>
          ) : null}
          <T v="caption" tone="mut">{`${from?.name ?? "Прежний клиент"} остаётся в клиентах. Из карточки уйдут только номера и email, которые добавил этот лид.`}</T>
          <ButtonPair second={{ label: t("common.cancel"), variant: "secondary", onPress: close }}
            main={{ label: to === null ? "Оставить без клиента" : t("est.client.change"), testID: "lead-move-go", onPress: () => {
              const undo = store.moveLeadClient(l.id, to!); close();
              if (undo !== NO_UNDO) toast.show(to === null ? "Лид без клиента" : `Лид у клиента ${target?.name ?? l.name}`, undo);
            } }} />
        </View>
      </Sheet>
    </>
  );
}
