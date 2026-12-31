/**
 * The one question «Похоже, клиент уже есть» (#4841, #5119): its sheet, the rows of the clients found and the two answers. WHO is asked
 * about and WHAT an answer does is the rule of the caller — a lead (./useLeadMatch), a client made by hand (../client/useNewClientMatch).
 * A closed question changes nothing. A client's card pressed: the sheet goes, the client opens, and «Назад» asks anew of what is true now.
 */
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { space } from "@octo/design-tokens";
import { View } from "react-native";
import { useStore } from "@/data/store";
import type { Customer } from "@/data/types";
import { canServe, leadOfProspect } from "@/features/clients";
import type { FoundClient, MatchSign } from "@/features/leads";
import { useI18n, type DictKey } from "@/i18n";
import { Button } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { initialsOf } from "@/ui/peopleFieldRule";
import { matchAnswers } from "./matchAnswers";
import { matchFacts } from "./matchFacts";
import { SheetFooter } from "@/ui/sheetFooter";

/** «Тот же телефон · другое имя»: why this client is shown; `said` with the name — it is not typed yet, so it is not «another» */
export function matchSigns(f: FoundClient, t: (k: DictKey) => string, said: readonly MatchSign[] = []): string {
  const words = f.signs.filter((s) => !said.includes(s)).map((s) => t(`leadMatch.${s}` as DictKey));
  if ((f.signs.includes("phone") || f.signs.includes("email")) && !f.signs.includes("name") && !f.signs.includes("nameLike") && !said.includes("name")) words.push(t("leadMatch.otherName"));
  const s = words.join(" · ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * One client found for the lead: the name, why he is shown, and who he is (his address and last job), with «Тот же клиент» — the same
 * row in the question and on the lead's card. «Не обслуживаем» and «Неактивный» say beside that what stops or what will change, and are
 * seen whole. `note` — instead of who he is. `whole` — the question's card: nothing is cut, each thing on a line of its own. What a tech
 * may not read of the client is not here (matchFacts).
 */
export function FoundClientRow({ f, note, onPick, onOpen, testID, pickID, whole, said, pickA11y, noAnswer }: { f: FoundClient; note?: string; onPick?: () => void; onOpen?: () => void; testID: string; pickID?: string; whole?: boolean; /** the signs the sentence over the card has said already */ said?: readonly MatchSign[]; /** what «Тот же клиент» is to a screen reader; none — «link the lead» */ pickA11y?: string; /** the new lead's form: no «Тот же клиент» here, so nothing is said of what it would do */ noAnswer?: boolean }) {
  const { db, role, mode } = useStore();
  const { t } = useI18n();
  const c = f.customer;
  const signs = f.signs.length ? matchSigns(f, t, said) : t("leadMatch.contact");
  const refused = c.status === "do_not_service";
  const archived = c.status === "archived";
  const facts = matchFacts(db, { role, mode }, c);
  const stops = refused ? [facts.reason, t("leadMatch.noNew")] : archived && role !== "tech" && !noAnswer ? [t("leadMatch.willActive")] : [];
  // the order of the card: the name, the status, the reason or the explanation, what matched, the address, the last job
  const told = (x: (string | undefined)[]) => x.filter((v): v is string => !!v);
  const explain = told(stops.length ? stops : [note]);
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
      verb={onPick ? { label: t("lead.thisIsHim"), a11y: pickA11y ?? t("lead.thisIsHimA11y", { name: c.name }), testID: pickID ?? `${testID}-pick`, onPress: onPick } : undefined}
      onPress={open}
      chevron={(full || !onPick) && !!open}
    />
  );
}

/** the caller's rule: `S` — whom the question is about, `R` — what the caller is told */
export interface MatchRule<S, R> {
  /** the clients to ask about now, without those of `not`; null — no question */
  find: (s: S, not: readonly string[]) => FoundClient[] | null;
  /** why it is asked, over the cards */
  why: (s: S, found: readonly FoundClient[]) => { text: string; said: readonly MatchSign[] };
  /** the question has no sense any more (said by the caller): its result */
  over?: (s: S) => R | undefined;
  /** «Тот же клиент»: the result; undefined — the question stays */
  pick: (s: S, c: Customer) => R | undefined | Promise<R | undefined>;
  /** «Новый клиент»: `not` — everyone the person has said «no» to */
  pickNew: (s: S, not: string[]) => R;
  /** what «Тот же клиент» does with the typed data: said under his card, never among his own facts (#5199) */
  tail?: (s: S, c: Customer) => readonly string[];
  /** «Тот же клиент» for a screen reader; none — «link the lead to …» */
  pickA11y?: (c: Customer) => string;
  /** closed without an answer; the screen has gone with the question open */
  closed: R;
  gone: R;
  /** a dialog that stands over the sheet */
  inside?: ReactNode;
}

export function useMatchQuestion<S, R>(rule: MatchRule<S, R>) {
  const store = useStore();
  const { t } = useI18n();
  const live = useRef(rule);
  live.current = rule;
  const [open, setOpen] = useState<{ about: S; found: FoundClient[]; not: readonly string[] } | null>(null);
  // the list stays drawn while the sheet slides away
  const [visible, setVisible] = useState(false);
  const resolver = useRef<((r: R) => void) | null>(null);
  const result = useRef<R>(rule.closed);
  /** a card pressed: the sheet goes and the client opens — the question waits, neither closed nor answered (founder 23.12) */
  const peek = useRef<string | null>(null);
  const away = useRef<{ about: S; not: readonly string[] } | null>(null);
  const asked = useRef(open);
  asked.current = open;
  /** the answer is given once the sheet has gone: the next sheet or screen never meets a leaving one (#743) */
  const settle = useCallback(() => {
    if (peek.current && asked.current) {
      const id = peek.current;
      peek.current = null;
      away.current = { about: asked.current.about, not: asked.current.not };
      return router.push(`/client/${id}`);
    }
    const r = resolver.current;
    resolver.current = null;
    setOpen(null);
    r?.(result.current);
  }, []);
  // back from the client: asked anew of what is true now — over meanwhile or no match any more, then nothing was begun and the old
  // question is not shown
  useFocusEffect(
    useCallback(() => {
      const was = away.current;
      if (!was) return;
      away.current = null;
      const over = live.current.over?.(was.about);
      if (over !== undefined) {
        result.current = over;
        return settle();
      }
      const found = live.current.find(was.about, was.not);
      if (!found) return settle();
      setOpen({ about: was.about, found, not: was.not });
      setVisible(true);
    }, [settle]),
  );
  useEffect(() => () => {
    resolver.current?.(live.current.gone);
    resolver.current = null;
  }, []);
  /** null — nothing to ask about; else the result, once the sheet has gone */
  const ask = useCallback((about: S, not: readonly string[] = []): Promise<R> | null => {
    const found = live.current.find(about, not);
    if (!found) return null;
    // one question at a time: a second press while it is up changes nothing
    if (resolver.current) return Promise.resolve(live.current.closed);
    result.current = live.current.closed;
    setOpen({ about, found, not });
    setVisible(true);
    return new Promise((done) => (resolver.current = done));
  }, []);
  const close = (r: R) => {
    result.current = r;
    setVisible(false);
  };
  const pick = async (f: FoundClient) => {
    if (!open || !visible) return;
    const r = live.current.over?.(open.about) ?? (await live.current.pick(open.about, f.customer));
    if (r !== undefined) close(r);
  };
  const look = (f: FoundClient) => {
    if (!open || !visible) return;
    peek.current = f.customer.id;
    setVisible(false);
  };
  const pickNew = () => {
    if (!open || !visible) return;
    close(live.current.over?.(open.about) ?? live.current.pickNew(open.about, [...open.not, ...open.found.map((f) => f.customer.id)]));
  };
  const newClient = { label: t("leadMatch.new"), variant: "secondary" as const, testID: "lead-match-new", onPress: pickNew };
  const found = open?.found ?? [];
  const only = matchAnswers(found.length) === "pair" ? found[0] : undefined;
  const why = open ? rule.why(open.about, found) : undefined;
  const tailOf = (f: FoundClient) => (open && rule.tail?.(open.about, f.customer)) || [];
  const row = (f: FoundClient) => (
    <FoundClientRow key={f.customer.id} f={f} testID={`lead-match-${f.customer.id}`} whole said={why!.said} pickA11y={rule.pickA11y?.(f.customer)} onPick={only ? undefined : () => void pick(f)} onOpen={() => look(f)} />
  );
  const sheet = (
    <Sheet visible={visible} onClose={() => close(rule.closed)} onExited={settle} title={t("leadMatch.title")}>
      {open ? (
        <View testID="lead-match" style={{ gap: space[4] }}>
          <View testID="lead-match-why">
            <T v="body">{why!.text}</T>
          </View>
          {found.some((f) => tailOf(f).length) ? (
            // each client's own consequences stand right under his card
            found.map((f) => (
              <View key={f.customer.id} style={{ gap: space[2] }}>
                <ListGroup separate>{row(f)}</ListGroup>
                {tailOf(f).length ? (
                  <View testID={`lead-match-${f.customer.id}-tail`}>
                    {tailOf(f).map((x) => <T key={x} v="body" tone="mut">{x}</T>)}
                  </View>
                ) : null}
              </View>
            ))
          ) : (
            <ListGroup separate>{found.map(row)}</ListGroup>
          )}
          {only ? (
            // DS §7.3 «Решение в шторке — одна пара»: one client found — the two answers stand together under his card
            <SheetFooter>
              <ButtonPair
                testID="lead-match-answers"
                second={newClient}
                // «не обслуживаем» is never the main answer
                main={{ label: t("lead.thisIsHim"), variant: canServe(store.db, only.customer.id) ? undefined : "secondary", accessibilityLabel: rule.pickA11y?.(only.customer) ?? t("lead.thisIsHimA11y", { name: only.customer.name }), testID: `lead-match-${only.customer.id}-pick`, onPress: () => void pick(only) }}
              />
            </SheetFooter>
          ) : (
            <SheetFooter>
              <Button {...newClient} icon="plus" full />
            </SheetFooter>
          )}
          {/* inside the sheet: the question stands over it */}
          {rule.inside}
        </View>
      ) : null}
    </Sheet>
  );
  return { ask, sheet, asking: visible, pending: !!open };
}
