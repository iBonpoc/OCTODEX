/**
 * «Не отправлено: сервер отвечает ошибкой» (docs/specs/23 §3): each change the server keeps answering with an error is
 * a card (rule 12) with «Повторить сейчас» and «Отменить изменение…». Discarding is irreversible: a second step says
 * what goes with it (rule 5) — the changes that wait for it leave the phone too.
 */
import { useClientResave } from "@/features/client/ClientResave";
import { useState, type ComponentProps } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { router, type Href } from "expo-router";
import { useStore, type StuckOp } from "@/data/store";
import type { RejectedOp } from "@/data/outboxRejected";
import { NO_RECORD_HREF, rejectedHint, rejectedKeepUntil, rejectedLabel, rejectedOpens } from "@/features/attention";
import { ExpenseRejected } from "@/features/ExpenseRejected";
import { useRejectedEstimateChoice } from "@/features/RejectedEstimateChoice";
import { useI18n } from "@/i18n";
import { stuckKindKey } from "@/data/syncLink";
import { Button, StatusChip } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { CardList, Card, ListRow, SectionTitle } from "@/ui/surfaces";
import { useToast } from "@/ui/overlays";

type ButtonProps = ComponentProps<typeof Button>;

function StuckCard({ op }: { op: StuckOp }) {
  const { t, day, time } = useI18n();
  const { retryOp, discardOp } = useStore();
  const [sure, setSure] = useState(false);
  // «Отменить изменение…» refused: it (or one that leaves with it) is on its way to the server right now
  const [busy, setBusy] = useState(false);
  return (
    <Card status="bad">
      <View testID={`stuck-${op.id}`} style={{ gap: space[2] }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] }}>
          <T v="body" w="semibold">
            {t(stuckKindKey(op.kind))}
          </T>
          {/* rule 2: the status is an icon and a word, not only the card's colour */}
          <StatusChip status="bad" label={op.sending ? t("sync.stuck.sending") : t("sync.stuck.chip")} />
        </View>
        <T v="caption" tone="mut">
          {t("sync.stuck.since", { when: `${day(op.since)} ${time(op.since)}` })}
          {op.waiting ? ` · ${t("sync.stuck.waiting", { n: op.waiting })}` : ""}
          {op.leaving ? ` · ${t("sync.stuck.leaving", { n: op.leaving })}` : ""}
        </T>
        {/* our own words: the server's text is English and technical (review #259) */}
        <T v="caption" tone="mut">
          {t("sync.stuck.note")}
        </T>
        {busy ? (
          <View testID={`stuck-busy-${op.id}`}>
            <T v="caption">{t("sync.stuck.busy")}</T>
          </View>
        ) : null}
        {!sure ? (
          <ButtonPair
            main={{ label: t("sync.stuck.retry"), icon: "refresh", variant: "secondary", disabled: op.sending, onPress: () => retryOp(op.id) }}
            second={{ label: t("sync.stuck.discard"), icon: "trash", variant: "ghost", disabled: op.sending, onPress: () => (setBusy(false), setSure(true)) }}
          />
        ) : (
          <View testID={`stuck-confirm-${op.id}`} style={{ gap: space[2] }}>
            <T v="body">
              {op.leaving
                ? t("sync.stuck.sureWaiting", { what: op.leavingKinds.map((x) => `${t(x.key)}: ${x.n}`).join(", ") })
                : t("sync.stuck.sure")}
            </T>
            {op.leavingMoney ? (
              <View testID={`stuck-money-${op.id}`} style={{ gap: space[1] }}>
                <StatusChip status="warn" label={t("sync.stuck.moneyChip")} />
                <T v="caption">{op.leaving ? t("sync.stuck.money") : t("sync.stuck.moneySelf")}</T>
              </View>
            ) : null}
            <ButtonPair
              second={{ label: t("sync.stuck.keep"), variant: "ghost", onPress: () => setSure(false) }}
              main={{
                label: t("sync.stuck.discardYes"),
                icon: "trash",
                variant: "secondary",
                disabled: op.sending,
                onPress: () => {
                  if (discardOp(op.id)) return;
                  setSure(false);
                  setBusy(true);
                },
              }}
            />
          </View>
        )}
      </View>
    </Card>
  );
}

/**
 * a money change the server refused (docs/specs/23 §3): what it was and its amount, when, our own words (not the
 * server's English text, review #259), «Открыть» the record it was about, «Понятно» to take it away
 */
function RejectedCard({ r, choice }: { r: RejectedOp; choice: ReturnType<typeof useRejectedEstimateChoice> }) {
  const { t, money, day, time } = useI18n();
  const { dismissRejected, role } = useStore();
  const toast = useToast();
  // #4601 C: a refused client edit — what the other phone changed and «Сохранить мои»
  const resave = useClientResave(r);
  // #2674 Б3: the edits are kept on this card — «Понятно» would throw them away without a word: it says «Сбросить»
  const kept = !!(r.estimateEdit || r.clientEdit);
  const dismiss: ButtonProps = {
    label: t(kept ? "est.rej.choice.reset" : "sync.rejected.ok"),
    icon: kept ? "trash" : "check",
    variant: "ghost",
    onPress: () => toast.show(t(kept ? "est.rej.choice.resetDone" : "sync.rejected.dismissed"), dismissRejected(r.id)),
  };
  // one step beside it: the choice about the kept edits, else «Открыть» (#5362). Grey: a sheet may hold several cards (DS §3.1 п.4)
  const opens = r.href !== NO_RECORD_HREF && rejectedOpens(r, role);
  const step: ButtonProps | null = choice.can(r)
    ? { testID: `rejected-choose-${r.id}`, label: choice.label(r), variant: "secondary", onPress: () => void choice.choose(r) }
    : (resave.action ?? (opens ? { testID: `rejected-open-${r.id}`, label: t("sync.rejected.open"), variant: "secondary", onPress: () => router.push(r.href as Href) } : null));
  return (
    <Card status="bad">
      <View testID={`rejected-${r.id}`} style={{ gap: space[2] }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] }}>
          <T v="body" w="semibold">
            {t(rejectedLabel(r), r.what === "module" ? { count: r.count ?? 0 } : {})}
            {r.amountCents != null ? ` · ${money(r.amountCents)}` : ""}
          </T>
          {/* rule 2: the status is an icon and a word */}
          <StatusChip status="bad" label={t("att.rejectedChip")} />
        </View>
        <T v="caption" tone="mut">
          {`${day(r.at)} ${time(r.at)}`} · {t(resave.button ? "client.rej.changedMeanwhileWhyResave" : rejectedHint(r, role, choice.mayCopy(r)))}
          {r.estimateEdit && rejectedKeepUntil(r.at) != null ? ` ${t("est.rej.choice.keepUntil", { date: day(new Date(rejectedKeepUntil(r.at)!).toISOString()) })}` : ""}
        </T>
        {resave.info}
        <ExpenseRejected r={r} />
        {/* with a choice of its own, «Открыть» stays a row «›» (#3064, DS §7.5: no column of buttons) */}
        {opens && (choice.can(r) || resave.action) ? (
          <View testID={`rejected-open-${r.id}`}>
            <ListRow title={t("sync.rejected.open")} onPress={() => router.push(r.href as Href)} />
          </View>
        ) : null}
        {step ? <ButtonPair main={step} second={dismiss} /> : <Button {...dismiss} />}
      </View>
    </Card>
  );
}

/** the cards of the sync sheet (features/SyncSheet, #5362): nothing when nothing is stuck or refused; `titles` — more than one kind */
export function StuckOps({ titles = false }: { titles?: boolean }) {
  const { t } = useI18n();
  const { stuckOps, rejectedOps } = useStore();
  // #2715 М3: one window for the screen, not one per card
  const choice = useRejectedEstimateChoice();
  return (
    <>
      {choice.dialog}
      {rejectedOps.length ? (
        <>
          {titles ? <SectionTitle title={t("sync.rejected.title")} /> : null}
          <CardList>
            {rejectedOps.map((r) => (
              <RejectedCard key={r.id} r={r} choice={choice} />
            ))}
          </CardList>
        </>
      ) : null}
      {stuckOps.length ? (
        <>
          {titles ? <SectionTitle title={t("sync.stuck.title")} /> : null}
          <CardList>
            {stuckOps.map((op) => (
              <StuckCard key={op.id} op={op} />
            ))}
          </CardList>
        </>
      ) : null}
    </>
  );
}
