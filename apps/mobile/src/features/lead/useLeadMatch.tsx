/**
 * #4841 «Тот же клиент / Новый клиент»: the one question before a lead without a client gets one — the inspection, the estimate, «Сделать
 * клиентом», an estimate from a module's thing. WHEN to ask is the rule's (`leadClientMatch`, act `ask`); a sure match is linked by itself,
 * nothing found — a new client, both without a question. The answer goes into the action itself: one write, one «Вернуть»; a closed
 * question changes nothing. Two outcomes stop the action: the question closed, and a client marked «do not service» — the lead is linked
 * to it (with «Вернуть») and the reason is said. A tech is never asked (he cannot change a lead's client).
 *   const match = useLeadMatch(); … const r = await match.ask(leadId); if (r.go) store.bookLead(id, at, r.answer); … {match.sheet}
 */
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { space } from "@octo/design-tokens";
import { View } from "react-native";
import { NO_UNDO } from "@/data/undo";
import { useStore } from "@/data/store";
import type { Customer, DB, Lead } from "@/data/types";
import { canServe, leadOfProspect } from "@/features/clients";
import { leadClientMatch, type FoundClient, type LeadClientAnswer, type LeadClientMatch, type MatchSign } from "@/features/leads";
import { useI18n, type DictKey } from "@/i18n";
import { Button } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useConfirm } from "@/ui/confirmDialog";
import { Sheet, useToast } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { initialsOf } from "@/ui/peopleFieldRule";
import { matchAnswers } from "./matchAnswers";
import { linkedMeanwhile, matchFacts } from "./matchFacts";
import { matchReason, reasonText } from "./matchReason";

export type LeadMatchResult = { go: true; answer?: LeadClientAnswer } | { go: false; /** the reason and its «Вернуть» are on a toast already */ said?: true; /** the lead got its client while the question waited: said, nothing done — a form under the question stays */ linked?: true; /** the screen has gone with the question open («Назад» of the browser): go nowhere from here */ gone?: true };

/** «Тот же телефон · другое имя»: why this client is shown */
export function matchSigns(f: FoundClient, t: (k: DictKey) => string, said: readonly MatchSign[] = []): string {
  const words = f.signs.filter((s) => !said.includes(s)).map((s) => t(`leadMatch.${s}` as DictKey));
  if ((f.signs.includes("phone") || f.signs.includes("email")) && !f.signs.includes("name") && !f.signs.includes("nameLike")) words.push(t("leadMatch.otherName"));
  const s = words.join(" · ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * One client found for the lead: the name, why he is shown, and who he is (his address and last job), with «Тот же клиент» — the same
 * row in the question and on the lead's card. «Не обслуживаем» and «Неактивный» say beside that what stops or what will change, and are
 * seen whole. `note` — instead of who he is. `whole` — the question's card: nothing is cut, each thing on a line of its own. What a tech
 * may not read of the client is not here (matchFacts).
 */
export function FoundClientRow({ f, note, onPick, onOpen, testID, pickID, whole, said }: { f: FoundClient; note?: string; onPick?: () => void; onOpen?: () => void; testID: string; pickID?: string; whole?: boolean; /** the signs the sentence over the card has said already */ said?: readonly MatchSign[] }) {
  const { db, role, mode } = useStore();
  const { t } = useI18n();
  const c = f.customer;
  const signs = f.signs.length ? matchSigns(f, t, said) : t("leadMatch.contact");
  const refused = c.status === "do_not_service";
  const archived = c.status === "archived";
  const facts = matchFacts(db, { role, mode }, c);
  const stops = refused ? [facts.reason, t("leadMatch.noNew")] : archived && role !== "tech" ? [t("leadMatch.willActive")] : [];
  // the order of the card: the name, the status, the reason or the explanation, what matched, the address, the last job
  const told = (x: (string | undefined)[]) => x.filter((v): v is string => !!v);
  const explain = told(refused || archived ? stops : [note]);
  const who = refused || archived || !note ? facts.who : [];
  const matched = (leadOfProspect(db, c) ? [t("leadMatch.isLead"), signs.charAt(0).toLowerCase() + signs.slice(1)].filter(Boolean).join(" · ") : signs) || undefined;
  const full = whole || refused || archived;
  const open = facts.mayOpen ? onOpen : undefined;
  return (
    <GroupRow
      testID={testID}
      lead={refused ? { icon: "alert" } : { initials: initialsOf(c.name) }}
      title={c.name}
      subtitle={full ? undefined : (explain[0] ?? matched)}
      extraStatus={refused ? { status: "bad", label: t("client.st.doNotService") } : archived ? { status: "neutral", label: t("client.st.archived") } : undefined}
      whole={full}
      lines={full ? told([...explain, matched, ...who]).map((text) => ({ text })) : undefined}
      extra={(full ? "" : explain.length ? matched : who.join(" · ")) || undefined}
      verb={onPick ? { label: t("lead.thisIsHim"), a11y: t("lead.thisIsHimA11y", { name: c.name }), testID: pickID ?? `${testID}-pick`, onPress: onPick } : undefined}
      onPress={open}
      chevron={full && !!open}
    />
  );
}

/** «Не обслуживаем» — «Тот же клиент» asks first, with the reason; true — link the lead all the same */
export function useRefusedConfirm(): [ReactNode, (c: Customer) => Promise<boolean>] {
  const { t } = useI18n();
  const [dialog, ask] = useConfirm();
  const confirm = useCallback(
    async (c: Customer) => {
      const reason = c.statusReason?.trim().replace(/[.!\s]+$/, "");
      const key = await ask({
        title: t("leadMatch.confirm.title", { name: c.name }),
        text: reason ? t("leadMatch.confirm.textWhy", { reason }) : t("leadMatch.confirm.text"),
        actions: [{ key: "back", label: t("k1.back"), tone: "cancel", testID: "lead-refused-back" }, { key: "link", label: t("leadMatch.confirm.yes"), testID: "lead-refused-yes" }],
        testID: "lead-refused-ask",
      });
      return key === "link";
    },
    [ask, t],
  );
  return [dialog, confirm];
}

export function useLeadMatch(): { ask: (leadId: string, not?: readonly string[]) => Promise<LeadMatchResult>; sheet: ReactNode; asking: boolean; /** the question is not over yet — also while the client is looked at */ pending: boolean } {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [dialog, confirmRefused] = useRefusedConfirm();
  const latest = useRef(store);
  latest.current = store;
  const [open, setOpen] = useState<{ lead: Lead; match: LeadClientMatch; not: readonly string[] } | null>(null);
  // the list stays drawn while the sheet slides away
  const [visible, setVisible] = useState(false);
  const resolver = useRef<((r: LeadMatchResult) => void) | null>(null);
  const result = useRef<LeadMatchResult>({ go: false });
  /** the lead has its client already (linked meanwhile): said, and nothing is done with the old question */
  const saidLinked = useCallback((leadId: string) => {
    const name = linkedMeanwhile(latest.current.db, leadId);
    if (!name) return false;
    toast.show(t("leadMatch.alreadyLinked", { name }));
    result.current = { go: false, linked: true };
    return true;
  }, [toast, t]);
  /** a card pressed: the sheet goes and the client opens — the question waits, neither closed nor answered (founder 23.12) */
  const peek = useRef<string | null>(null);
  const away = useRef<{ lead: string; not: readonly string[] } | null>(null);
  const asked = useRef(open);
  asked.current = open;
  /** the answer is given once the sheet has gone: the next sheet or screen never meets a leaving one (#743) */
  const settle = useCallback(() => {
    if (peek.current && asked.current) {
      const id = peek.current;
      peek.current = null;
      away.current = { lead: asked.current.lead.id, not: asked.current.not };
      return router.push(`/client/${id}`);
    }
    const r = resolver.current;
    resolver.current = null;
    setOpen(null);
    r?.(result.current);
  }, []);
  // back from the client: asked anew of what is true now — linked meanwhile or no match any more, then nothing was begun and the old
  // question is not shown
  useFocusEffect(
    useCallback(() => {
      const was = away.current;
      if (!was) return;
      away.current = null;
      const { db, role } = latest.current;
      const lead = db.leads.find((l) => l.id === was.lead);
      const match = lead && role !== "tech" ? leadClientMatch(db as DB, lead, was.not) : null;
      if (saidLinked(was.lead)) return settle();
      if (!lead || match?.act !== "ask") return settle();
      setOpen({ lead, match, not: was.not });
      setVisible(true);
    }, [settle, saidLinked]),
  );
  useEffect(() => () => {
    resolver.current?.({ go: false, gone: true });
    resolver.current = null;
  }, []);
  const ask = useCallback((leadId: string, not: readonly string[] = []): Promise<LeadMatchResult> => {
    const { db, role } = latest.current;
    const pass: LeadMatchResult = not.length ? { go: true, answer: { not: [...not] } } : { go: true };
    const lead = db.leads.find((l) => l.id === leadId);
    const match = lead && role !== "tech" ? leadClientMatch(db as DB, lead, not) : null;
    if (!lead || match?.act !== "ask") return Promise.resolve(pass);
    // one question at a time: a second press while it is up changes nothing
    if (resolver.current) return Promise.resolve({ go: false });
    result.current = { go: false };
    setOpen({ lead, match, not });
    setVisible(true);
    return new Promise((done) => (resolver.current = done));
  }, []);
  const close = (r: LeadMatchResult) => {
    result.current = r;
    setVisible(false);
  };
  const pick = async (f: FoundClient) => {
    if (!open || !visible) return;
    const c = f.customer;
    if (saidLinked(open.lead.id)) return close(result.current);
    if (canServe(store.db, c.id)) return close({ go: true, answer: { link: c.id } });
    // «не обслуживаем»: asked first; yes — the lead is his, and nothing new is made for him (the reason is on the lead's card too)
    if (!(await confirmRefused(c))) return;
    if (saidLinked(open.lead.id)) return close(result.current);
    const undo = latest.current.linkLeadToClient(open.lead.id, c.id);
    if (undo !== NO_UNDO) toast.show(t("leadMatch.stopped", { name: c.name }), undo);
    close({ go: false, said: true });
  };
  const look = (f: FoundClient) => {
    if (!open || !visible) return;
    peek.current = f.customer.id;
    setVisible(false);
  };
  const pickNew = () => {
    if (!open || !visible) return;
    if (saidLinked(open.lead.id)) return close(result.current);
    close({ go: true, answer: { not: [...open.not, ...open.match.ask.map((f) => f.customer.id)] } });
  };
  const newClient = { label: t("leadMatch.new"), variant: "secondary" as const, testID: "lead-match-new", onPress: pickNew };
  const found = open?.match.ask ?? [];
  const only = matchAnswers(found.length) === "pair" ? found[0] : undefined;
  const reason = open ? matchReason(open.lead, found) : undefined;
  const sheet = (
    <Sheet visible={visible} onClose={() => close({ go: false })} onExited={settle} title={t("leadMatch.title")}>
      {open ? (
        <View testID="lead-match" style={{ gap: space[4] }}>
          <View testID="lead-match-why">
            <T v="body">{reasonText(reason!, open.lead.name, t)}</T>
          </View>
          <ListGroup separate>
            {found.map((f) => (
              <FoundClientRow key={f.customer.id} f={f} testID={`lead-match-${f.customer.id}`} whole said={reason?.said} onPick={only ? undefined : () => void pick(f)} onOpen={() => look(f)} />
            ))}
          </ListGroup>
          {only ? (
            // DS §7.3 «Решение в шторке — одна пара»: one client found — the two answers stand together under his card
            <ButtonPair
              testID="lead-match-answers"
              second={newClient}
              // «не обслуживаем» is never the main answer
              main={{ label: t("lead.thisIsHim"), variant: canServe(store.db, only.customer.id) ? undefined : "secondary", accessibilityLabel: t("lead.thisIsHimA11y", { name: only.customer.name }), testID: `lead-match-${only.customer.id}-pick`, onPress: () => void pick(only) }}
            />
          ) : (
            <Button {...newClient} icon="plus" full />
          )}
          {/* inside the sheet: the question stands over it */}
          {dialog}
        </View>
      ) : null}
    </Sheet>
  );
  return { ask, sheet, asking: visible, pending: !!open };
}
