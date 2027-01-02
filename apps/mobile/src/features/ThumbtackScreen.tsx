/**
 * «Компания → Лиды → Thumbtack», /company/intake/thumbtack (#5582; DS §8.14): the contractor pastes one link on Thumbtack's «Create a webhook» page, and
 * leads come into GoRix by themselves. Opening the screen never changes a key: it may only make the company's first one; another
 * link — by a confirmed press. The link is kept on the phone only until the first request comes by it; «Работает» is said by the server's mark of that request, never by a press.
 * The director (owner / admin) connects; the office is told the owner sees the state; the technician has no way here.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { onAppActive, onWindowFocus } from "@/data/appActive";
import { usePersistentState } from "@/data/persist";
import { useAuth } from "@/cloud/auth";
import { useI18n } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { checkEndpoint, createEndpoint, listEndpoints, listEvents, listSignals, oldLink, rotateEndpoint, setEndpoint, signalsNow } from "@/cloud/intakeSettings";
import type { IntakeEndpoint, IntakeEvent, IntakeSignal, OldLink } from "@/features/intakeSettings";
import {
  brokenWays, connectionOf, isPageWay, lastLeadEvent, latestSignal, LINK_TAIL, linkDay, linkEnd, linkFits, linkSpent, liveWays, mayMakeLink, needsLink, newLinkAsk, phaseOf, POLL_MS, refusalKey,
  spareWay, staleDays, THUMBTACK_PAGES, thumbtackSource, WAIT_MS, webhookLink, type SavedLink, type Way,
} from "@/features/thumbtack";
import { cameBack, checkCame, checkStep, startCheck, type Check, type SelfAnswer } from "@/features/thumbtackCheck";
import { copyChecked } from "@/features/copyChecked";
import { openPage } from "@/features/openPage";
import { finePointer } from "@/ui/pointer";
import { THUMBTACK_PREFIX } from "@/features/thumbtackKey";
import { CHECK_MARKS, PICTURES, type PagePicture } from "@/features/thumbtackPictures";
import { Button } from "@/ui/controls";
import { useConfirm } from "@/ui/confirmDialog";
import { ListGroup } from "@/ui/groupedList";
import { GuideNote, GuidePicture, GuideStep, LinkRow, strong, WaitNote, type GuideMark } from "@/ui/guideStep";
import { ActionRow } from "@/ui/multiValueField";
import { useToast } from "@/ui/overlays";
import { PickerSheet } from "@/ui/pickerSheet";
import { Icon, T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { Card, Empty } from "@/ui/surfaces";
import { GuideScreen } from "@/ui/templates";

interface Loaded {
  endpoints: IntakeEndpoint[];
  signals: IntakeSignal[];
  events: IntakeEvent[];
  /** the link before each Thumbtack way in (owner / admin) */
  old: Record<string, OldLink>;
  /** when this answer was asked for (ms) */
  askedAt: number;
}

export function ThumbtackScreen() {
  const store = useStore();
  const auth = useAuth();
  const { t, tn, day, time } = useI18n();
  const toast = useToast();
  const help = useHelp("thumbtack");
  const [dialog, ask] = useConfirm();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/company/leads"));
  const cloud = store.mode === "cloud";
  const companyId = auth.company?.companyId;
  const director = store.role === "director";
  const source = thumbtackSource(store.db.sources);

  const [saved, setSaved, savedReady] = usePersistentState<SavedLink | null>(`${THUMBTACK_PREFIX}${companyId ?? "demo"}.${auth.userId ?? "demo"}`, null, { immediate: true });
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  /** «failed» — the link was not copied: «Скопировать» is the main button; «byHand» — copied by it: Thumbtack is next */
  const [noCopy, setNoCopy] = useState<"no" | "failed" | "byHand">("no");
  const [show, setShow] = useState<"none" | "steps" | "add">("none");
  /** «Проверить» (#5663): GoRix is asked about this way in (`busy`); `bad` — what it said when it is not ready */
  const [probe, setProbe] = useState<{ id: string; busy: boolean; bad?: Exclude<SelfAnswer, "ready">; /** when it said so (ms) */ at?: number } | null>(null);
  /** GoRix is ready: now Thumbtack's signal, newer than what was there */
  const [check, setCheck] = useState<Check | null>(null);
  /** the signal the check waited for */
  const [came, setCame] = useState<IntakeSignal | null>(null);
  /** the check that goes now: an answer of an older one is not listened to */
  const probing = useRef(0);
  /** what came while this screen waited — «Работает» with «Открыть лид» / «К лидам» */
  const [arrived, setArrived] = useState<IntakeSignal | null>(null);
  /** the server did not make a link: why, and the same step again — only by a press */
  const [refused, setRefused] = useState<{ why: ReturnType<typeof refusalKey>; again: () => void } | null>(null);
  /** a way in that brings nothing while another one works: «Исправить» opens its own state */
  const [fixId, setFixId] = useState<string | null>(null);
  /** «Новая ссылка» and «Проверить» with several ways in: which one; what follows comes when the list is gone */
  const [picking, setPicking] = useState<"new" | "check" | null>(null);
  const picked = useRef<string | null>(null);
  /** what the list is for: it keeps its words while it goes away */
  const pickFor = useRef<"new" | "check">("new");
  if (picking) pickFor.current = picking;
  const latch = useRef(false);

  const load = useCallback(async () => {
    // the office cannot read the ways in: nothing to ask, nothing of another way in to show
    if (!cloud || !companyId || !director) return;
    const askedAt = Date.now();
    try {
      const [signals, events, endpoints] = await Promise.all([listSignals(companyId), listEvents(companyId), listEndpoints(companyId)]);
      const old = Object.fromEntries(await Promise.all(endpoints.filter(isPageWay).map(async (e) => [e.id, await oldLink(e.id)] as const)));
      setData({ signals, events, endpoints, old, askedAt });
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setNow(Date.now());
  }, [cloud, companyId, director]);

  // on coming to the screen and back to the app (Thumbtack's window closed, the tab switched back)
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => {
    // the minute of «Проверить» goes from here, not from the press of «Открыть»
    const back = () => {
      const at = Date.now();
      setCheck((c) => c && cameBack(c, at));
    };
    const offs = [onAppActive(() => (back(), void load())), onWindowFocus(back)];
    return () => offs.forEach((off) => off());
  }, [load]);

  const mine = (data?.endpoints ?? []).filter((e) => isPageWay(e));
  const signals = data?.signals ?? [];
  const allWays: Way[] = mine.map((e) => ({ id: e.id, rotatedAt: e.rotatedAt, old: data?.old[e.id]?.state ?? "none", enabled: e.enabled }));
  // once it is put right the screen is about all of them again
  const fixing = brokenWays(allWays, signals).find((w) => w.id === fixId);
  const ways = fixing ? [fixing] : allWays;
  // what came by a link that is over says nothing of the one that works
  const ids = liveWays(ways).map((w) => w.id);
  const lastLead = lastLeadEvent(data?.events ?? [], ids);
  const leadAt = lastLead?.at ?? latestSignal(signals, ids, "lead")?.at;
  const days = staleDays(leadAt, now);
  const { health, latest, wayId } = connectionOf({ ways, signals, stale: days !== null, led: !!lastLead });
  const connected = health === "working" || health === "stale" || health === "noLead";
  const adding = show === "add" && connected;
  /** the link kept on this phone — only while it is the present link of a way in (never an older or another one) */
  const fits = mine.find((e) => linkFits(saved, e));
  const kept = fits && saved ? saved : null;
  /** …and the one to show: to be pasted now */
  const target = kept && (adding || (needsLink(health) && (!wayId || kept.endpointId === wayId))) ? kept : null;
  /** «one more profile»: the way in made before (here or on another device) and not used yet */
  const spare = spareWay(mine, signals, kept?.endpointId);
  const way = (adding ? spare : undefined) ?? mine.find((e) => e.id === wayId) ?? mine.find((e) => e.enabled) ?? mine[0];

  // the first request by the saved link has come: the link leaves the phone
  const keptCame = kept ? latestSignal(signals, [kept.endpointId]) : undefined;
  const spent = !!kept && linkSpent(kept, signals, allWays);
  useEffect(() => {
    if (!spent || !keptCame || !kept) return;
    // long after it was opened — no «just came»: the screen simply says how the connection is
    if (!check && keptCame.kind !== "unknown" && kept.openedAt && Date.now() - kept.openedAt < WAIT_MS * 5) {
      setArrived(keptCame);
      setCame(null);
    }
    setSaved(null);
    setShow("none");
    setNoCopy("no");
  }, [spent]); // eslint-disable-line react-hooks/exhaustive-deps
  const answer = check ? checkCame(check, signals) : undefined;
  useEffect(() => {
    if (!answer) return;
    setCame(answer);
    setCheck(null);
  }, [answer?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const endCheck = () => {
    probing.current++;
    setProbe(null);
    setCheck(null);
    setCame(null);
  };
  /** GoRix asks itself about this way in: nothing is written by it, «Работает» stays as it was */
  const runCheck = async (id: string) => {
    if (!companyId || probe?.busy) return;
    const run = ++probing.current;
    // «Повторить» of a new link that was refused is over: left at the bottom it would stop the link that is checked
    setRefused(null);
    setProbe((was) => ({ ...was, id, busy: true }));
    // what was there before: as the server has it now, not as the screen was opened
    const [said, before] = await Promise.all([checkEndpoint(id), signalsNow(companyId)]);
    if (run !== probing.current) return;
    setArrived(null);
    if (said !== "ready" || !before) {
      setProbe({ id, busy: false, bad: said === "ready" ? "down" : said, at: Date.now() });
      if (said === "off" || said === "gone") void load();
      return;
    }
    endCheck();
    setShow("none");
    setCheck(startCheck(id, before));
  };

  // the way in of «one more profile» was made on another device: once something comes by it, it is connected
  const spareWas = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (show === "add" && !kept && spareWas.current && spareWas.current !== spare?.id) setShow("none");
    spareWas.current = show === "add" ? spare?.id : undefined;
  }, [show, spare?.id, kept]);

  /** a new way in: by itself only when the server has none of this screen's; «one more profile» — by its press */
  const make = useCallback(async (how: "first" | "add") => {
    if (!companyId || !source || latch.current) return;
    latch.current = true;
    setRefused(null);
    try {
      // the fresh answer of the server, not what the screen holds
      const [there, came] = await Promise.all([listEndpoints(companyId), listSignals(companyId)]);
      if (how === "first" ? there.some(isPageWay) : spareWay(there, came)) return await load();
      const r = await createEndpoint(companyId, "webhook", source.id, "thumbtack");
      setSaved({ endpointId: r.id, token: r.token });
      await load();
    } catch (e) {
      setRefused({ why: refusalKey(e instanceof Error ? e.message : ""), again: () => void make(how) });
    } finally {
      latch.current = false;
    }
  }, [companyId, source, load, setSaved]);
  // opening the screen never changes a key: the only thing it may do is make the company's first one
  const wantFirst = mayMakeLink({ director, loaded: !!data && savedReady && !!source, failed, refused: !!refused, online: store.online, ways: mine.length });
  useEffect(() => {
    if (wantFirst) void make("first");
  }, [wantFirst]); // eslint-disable-line react-hooks/exhaustive-deps

  /** another link for the same way in — only from a confirmed press. `keepOld` — the one before works until the new one does */
  const replaceLink = async (id: string, keepOld: boolean) => {
    if (latch.current) return;
    latch.current = true;
    setRefused(null);
    try {
      const baseline = latestSignal(signals, [id])?.at;
      const r = await rotateEndpoint(id, { keepOld });
      setSaved({ endpointId: r.id, token: r.token, baseline });
      // a link of a profile nothing has come by: the others work, so its link is shown as «one more profile»
      setShow((was) => (was === "add" || (connected && !baseline) ? "add" : "none"));
      endCheck();
      setArrived(null);
      setNoCopy("no");
      await load();
    } catch (e) {
      setRefused({ why: refusalKey(e instanceof Error ? e.message : ""), again: () => void replaceLink(id, keepOld) });
    } finally {
      latch.current = false;
    }
  };
  const askNewLink = async (id: string, keepOld: boolean) => {
    const q = newLinkAsk(data?.old[id]?.state ?? "none", keepOld);
    const yes = await ask({
      title: t("tt.newAsk", { tail: linkEnd(mine.find((e) => e.id === id)) }),
      text: t(q.text),
      testID: "tt-new-ask",
      actions: [
        { key: "no", label: t("common.cancel"), tone: "cancel" },
        { key: "yes", label: t("tt.make"), tone: q.danger ? "danger" : "primary" },
      ],
    });
    if (yes !== "yes") return;
    if (!store.online) return toast.show(t("tt.offline"), undefined, { tone: "bad" });
    await replaceLink(id, keepOld);
  };

  // while something is awaited the server is asked every few seconds
  const waiting = director && !!data && (!!check || !!kept || adding || (health !== "working" && health !== "stale"));
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(id);
  }, [waiting, load]);

  const shell = (children: ReactNode) => (
    <GuideScreen testID="tt" title={t("tt.title")} help={help} back={back}>
      {children}
    </GuideScreen>
  );
  if (!cloud || !companyId) {
    return shell(
      <View testID="tt-cloud-only">
        <Empty icon="inbox" title={t("tt.demo")} action={<Button label={t("account.signIn")} icon="user" variant="secondary" onPress={() => router.push("/auth/sign-in")} />} />
      </View>,
    );
  }
  if (!director) {
    return shell(
      <View style={{ gap: space[3] }}>
        <T tone="mut">{t("tt.introOn")}</T>
        <Card>
          <View testID="tt-office-state" style={{ gap: space[1] }}>
            <T v="heading">{t("tt.ownerSees")}</T>
            <T v="caption" tone="mut">{t("tt.owner")}</T>
          </View>
        </Card>
      </View>,
    );
  }
  if (!data || !source) {
    return shell(
      <View testID={failed ? "tt-failed" : "tt-loading"}>
        {failed ? (
          <Empty icon="alert" title={store.online ? t("tt.failed") : t("tt.offline")} action={<Button label={t("intake.retry")} variant="secondary" onPress={() => load()} />} />
        ) : data ? (
          <Empty icon="alert" title={t("tt.noSource")} hint={t("tt.noSourceHint")} />
        ) : (
          <Empty icon="clock" title={t("portal.loading")} />
        )}
      </View>,
    );
  }

  const link = target ? webhookLink(target.token) : "";
  const when = (iso: string) => {
    const d = day(iso);
    return d === day(new Date(now).toISOString()) ? t("tt.today", { time: time(iso) }) : `${d} ${time(iso)}`;
  };

  const copy = async () => {
    const ok = !!link && (await copyChecked(link));
    setNoCopy((was) => (!ok ? "failed" : was === "failed" ? "byHand" : was));
    toast.show(ok ? t("tt.copied") : t("tt.noCopy"), undefined, ok ? undefined : { tone: "bad" });
    return ok;
  };
  const disabled = health === "disabled";
  /** the new link is to be pasted (or nothing is connected yet) */
  const pasting = needsLink(health);
  const several = mine.length > 1;
  const checked = check && connected && !adding ? mine.find((e) => e.id === check.id) : undefined;
  /** the check says this one is switched off (or it was, while Thumbtack was awaited) — until a later answer has it on again */
  const offWay = connected && !adding ? (checked && !checked.enabled ? checked : probe?.bad === "off" ? mine.find((e) => e.id === probe.id && (!e.enabled || data.askedAt <= (probe.at ?? 0))) : undefined) : undefined;
  const checking = checked && !offWay ? check : null;
  const step = checking ? checkStep(checking, data.askedAt) : undefined;
  const badProbe = connected && !adding && !offWay && (probe?.bad === "down" || probe?.bad === "gone") ? probe : null;
  /** a link is to be pasted, but the whole of it is not on this phone: it is shown only where it was made */
  const lost = (pasting || (adding && !!spare)) && !target && !!way && savedReady;
  const ok = !!arrived && (health === "working" || health === "stale");
  const stepsShown = !disabled && (pasting || health === "unreadable" || (connected && show !== "none"));
  const withLink = !!target && stepsShown;
  /** the webhook is there on Thumbtack already: its link is replaced, no second one */
  const pasteTo = adding ? spare : pasting ? way : undefined;
  const replacing = !!pasteTo && (!!pasteTo.rotatedAt || signals.some((s) => s.endpointId === pasteTo.id));
  // a webhook is made only for a link that has none; all the rest is on their list
  const page = (pasting || adding) && !replacing ? THUMBTACK_PAGES.create : THUMBTACK_PAGES.hooks;
  const there = page === THUMBTACK_PAGES.hooks;
  const phase = phaseOf(target?.openedAt, now);

  const open = () => {
    const at = Date.now();
    setNow(at);
    if (target) setSaved({ ...target, openedAt: at });
    else if (check) setCheck({ ...check, openedAt: at, backAt: undefined });
    void openPage(page).then((closed) => {
      const back = Date.now();
      if (closed) setCheck((c) => c && cameBack(c, back));
      void load();
    }).catch(() => {});
  };
  const go = async () => {
    if (await copy()) open();
  };
  const addProfile = () => {
    setNoCopy("no");
    endCheck();
    setShow("add");
    // a profile added before and not used yet keeps its link: no second one
    if (!spare) void make("add");
  };
  const enable = async () => {
    const id = offWay?.id ?? way?.id;
    if (!id) return;
    if (!store.online) return toast.show(t("tt.offline"), undefined, { tone: "bad" });
    try {
      await setEndpoint(id, { enabled: true });
      endCheck();
      await load();
    } catch {
      toast.show(t("intake.set.failed"), undefined, { tone: "bad" });
    }
  };

  const picture = () => toast.show(stepsShown || checking ? t("tt.picture") : t("tt.pictureOnly"));
  const shot = (p: PagePicture, alt: string, marked?: GuideMark[]) => (
    <GuidePicture source={p.source} ratio={p.ratio} rings={p.rings} marks={marked} alt={alt} onPress={picture} />
  );

  const steps = (
    <View testID="tt-steps" style={{ gap: space[3] }}>
      <T>{t("tt.howSee")}</T>
      <GuideStep n={1} title={t("tt.s1")}>
        {withLink ? <LinkRow testID="tt-link" label={t("tt.yourLink")} value={link} tail={LINK_TAIL} copyLabel={t("tt.copy")} onCopy={() => void copy()} /> : null}
        {shot(PICTURES.link, t("tt.alt.link"))}
        {withLink ? <T>{strong(t(finePointer() ? "tt.pasteMouse" : "tt.paste"))}</T> : connected && !adding ? <T>{strong(t("tt.pasted"))}</T> : null}
      </GuideStep>
      <GuideStep skip title={t("tt.skip")}>{shot(PICTURES.auth, t("tt.alt.auth"))}</GuideStep>
      <GuideStep n={2} title={t("tt.s2")}>{shot(PICTURES.business, t("tt.alt.business"))}</GuideStep>
      <GuideStep n={3} title={t("tt.s3")}>
        {shot(PICTURES.checks, t("tt.alt.checks"), CHECK_MARKS.map((m) => ({ ...m, label: t(m.yes ? "tt.mark" : "tt.noMark") })))}
        <T v="caption" tone="mut">{t("tt.later")}</T>
      </GuideStep>
      <GuideStep skip title={t("tt.skip")}>
        {shot(PICTURES.status, t("tt.alt.status"))}
        <T>{strong(t("tt.enabled"))}</T>
      </GuideStep>
      {/* a webhook that is there is saved, not created: their button has another name */}
      <GuideStep n={4} title={t(there ? "tt.s4save" : "tt.s4")}>{there ? null : shot(PICTURES.create, t("tt.alt.create"))}</GuideStep>
      <GuideStep n={5} title={t("tt.s5")}>
        <T>{t("tt.s5where")}</T>
        {shot(PICTURES.test, t("tt.alt.test"))}
        <T>{t("tt.s5sent")}</T>
        {shot(PICTURES.sent, t("tt.alt.sent"))}
      </GuideStep>
    </View>
  );

  const why = (
    <Card>
      <View testID="tt-why" style={{ gap: space[2] }}>
        <T v="heading">{t("tt.whyTitle")}</T>
        {(["tt.why1", "tt.why2", "tt.why3", "tt.why4", replacing ? "tt.whySaved" : "tt.whyMade", "tt.why5"] as const).map((k) => (
          <View key={k} style={{ flexDirection: "row", gap: space[2] }}>
            <T>•</T>
            <T style={{ flex: 1 }}>{strong(t(k))}</T>
          </View>
        ))}
      </View>
    </Card>
  );

  /** the state in words above the steps; the way out is the button at the bottom */
  const note = health === "renew" || health === "dead" || health === "viaOld" ? (
    <GuideNote testID={`tt-note-${health}`} tone={health === "dead" ? "bad" : health === "viaOld" ? "warn" : "info"} text={t(`tt.${health}`, { date: linkDay(data.old[wayId ?? ""]?.until ?? new Date(now).toISOString()) })} />
  ) : health === "unreadable" ? (
    <GuideNote testID="tt-note-unreadable" tone="warn" title={t("tt.unreadableTitle")} text={t("tt.unreadable")} />
  ) : null;

  /** which link it is about, when there are several */
  const nameOf = (id: string) => (several && mine.some((e) => e.id === id) ? <T w="semibold">{t("tt.fixTitle", { tail: linkEnd(mine.find((e) => e.id === id)) })}</T> : null);
  const checkable = mine.filter((e) => e.enabled);
  const askCheck = () => (checkable.length > 1 ? setPicking("check") : checkable[0] ? void runCheck(checkable[0].id) : undefined);
  const checkButton = (onPress: () => void) => (
    <Button testID="tt-check" label={t(probe?.busy ? "tt.checkBusy" : "tt.check")} variant="secondary" full loading={!!probe?.busy} onPress={onPress} />
  );
  const stateCard = badProbe ? (
    <Card>
      <View testID={`tt-check-${badProbe.bad}`} style={{ gap: space[3] }}>
        <GuideNote bare tone="bad" title={t("tt.checkDown")} text={t(badProbe.bad === "gone" ? "tt.checkGoneText" : "tt.checkDownText")} />
        {nameOf(badProbe.id)}
        {checkButton(() => (badProbe.bad === "gone" ? askCheck() : void runCheck(badProbe.id)))}
      </View>
    </Card>
  ) : (
    <Card>
      <View testID="tt-state" style={{ gap: space[3] }}>
        {health === "noLead" ? (
          <GuideNote bare testID="tt-nolead" tone="warn" title={t("tt.noLeadTitle")} text={t("tt.noLead")} />
        ) : health === "stale" && !came ? (
          <GuideNote bare testID="tt-stale" tone="warn" text={tn("tt.stale", days ?? 0)} />
        ) : (
          <StatusNote testID="tt-working" tone="ok" v="heading">{t("tt.working")}</StatusNote>
        )}
        {came ? (
          <View testID="tt-came" style={{ gap: space[1] }}>
            <T tone="mut">{t(came.kind === "lead" ? "tt.gotLead" : came.kind === "other" ? "tt.checkCame" : "tt.checkCameOther", { when: when(came.at) })}</T>
            {nameOf(came.endpointId)}
          </View>
        ) : null}
        {lastLead && !ok ? (
          <Card inner onPress={() => router.push(`/lead/${lastLead.leadId}`)} accessibilityLabel={`${t("tt.lastLead")}: ${lastLead.name ?? ""}`}>
            <View testID="tt-last-lead">
              <T v="caption" tone="mut">{health === "stale" ? t("tt.lastLead") : `${t("tt.lastLead")} · ${when(lastLead.at)}`}</T>
              <T w="semibold">{lastLead.name || lastLead.phone || t("intake.set.noName")}</T>
            </View>
          </Card>
        ) : latest && !came && health !== "noLead" ? (
          <T>{t(latest.kind === "lead" ? "tt.gotLead" : "tt.gotCheck", { when: when((arrived ?? latest).at) })}</T>
        ) : null}
        {checkButton(askCheck)}
      </View>
    </Card>
  );

  const checkView = checking ? (
    <>
      <GuideStep n={1} title={t("tt.checkReady")} testID="tt-check-ready">
        {nameOf(checking.id)}
        <StatusNote tone="ok">{t("tt.checkReadyText")}</StatusNote>
        <T tone="mut">{t("tt.checkUnseen")}</T>
      </GuideStep>
      <GuideStep n={2} title={t(step === "none" ? "tt.checkNone" : "tt.checkSignal")} testID="tt-check-signal">
        {step === "none" ? <GuideNote bare testID="tt-check-none" tone="warn" text={t("tt.checkNoneText")} /> : <T tone="mut">{t("tt.checkSignalText")}</T>}
        <View style={{ gap: space[2] }}>
          <T>{strong(t("tt.checkPick"))}</T>
          {shot(PICTURES.pick, t("tt.alt.pick"))}
        </View>
        <View style={{ gap: space[2] }}>
          <T>{strong(t("tt.checkTest"))}</T>
          {shot(PICTURES.test, t("tt.alt.test"))}
        </View>
        <T v="caption" tone="mut">{t("tt.checkPicture")}</T>
      </GuideStep>
    </>
  ) : null;

  const heads = mine.filter((e) => ways.some((w) => w.id === e.id));
  const on = heads.filter((e) => e.enabled);
  /** the links «Новая ссылка» may replace: a switched-off one is put right by «Исправить» */
  const choice = on.length ? on : heads;
  const aboutWay = (e: IntakeEndpoint) => {
    const lead = lastLeadEvent(data.events, [e.id])?.at ?? latestSignal(signals, [e.id], "lead")?.at;
    const made = t("tt.madeOn", { date: linkDay(e.rotatedAt ?? e.createdAt ?? new Date(now).toISOString()) });
    return `${made} · ${!lead ? t("tt.leadNever") : t("tt.leadOn", { date: day(lead) === day(new Date(now).toISOString()) ? t("tt.todayWord") : linkDay(lead) })}`;
  };
  const broken = adding || fixing ? [] : brokenWays(allWays, signals, connected ? undefined : wayId);
  const brokenList = broken.length ? (
    <Card>
      <View testID="tt-broken" style={{ gap: space[3] }}>
        {broken.map((w) => (
          <StatusNote key={w.id} testID={`tt-broken-${w.id}`} tone={w.enabled ? "bad" : "warn"} v="body"
            action={{ label: t("tt.fix"), testID: `tt-fix-${w.id}`, onPress: () => { setFixId(w.id); setShow("none"); endCheck(); setArrived(null); setNoCopy("no"); } }}>
            {t(w.enabled ? "tt.brokenDead" : "tt.brokenOff", { tail: linkEnd(mine.find((e) => e.id === w.id)) })}
          </StatusNote>
        ))}
      </View>
    </Card>
  ) : null;

  const newRow = way ? (
    <View testID="tt-new"><ActionRow inGroup icon="refresh" tone="bad" label={t("tt.newLink")} hint={t("tt.newLinkHint")} onPress={() => (checking || offWay ? void askNewLink((checking ?? offWay)!.id, false) : choice.length > 1 ? setPicking("new") : void askNewLink(way.id, false))} /></View>
  ) : null;

  /* ---- the panel at the bottom: a line about what is going on, and the screen's one button ---- */
  const waitLine = <WaitNote testID="tt-waiting" label={t("tt.waiting")} />;
  const lateLine = <GuideNote bare center testID="tt-late" tone="warn" text={t("tt.late")} />;
  const status = phase === "wait" ? waitLine : phase === "fail" ? lateLine : undefined;
  const openStep = { label: t("tt.open"), onPress: open, testID: "tt-open", above: status };
  const goStep = { label: t("tt.go"), onPress: () => void go(), testID: "tt-go", above: status };
  /** the link is still being made */
  const making = (pasting && !way) || (adding && !target && !spare);
  let dock: { above?: ReactNode; label: string; onPress: () => void; testID: string; secondary?: boolean; disabled?: boolean } | null = null;
  if (refused) dock = { label: t("intake.retry"), onPress: refused.again, testID: "tt-again", secondary: refused.why === "tt.no.limit" };
  else if (ok) {
    const leadId = arrived?.kind === "lead" ? lastLead?.leadId : undefined;
    dock = leadId ? { label: t("tt.openLead"), onPress: () => router.push(`/lead/${leadId}`), testID: "tt-open-lead" } : { label: t("tt.toLeads"), onPress: () => router.push("/leads"), testID: "tt-to-leads" };
  } else if (disabled || offWay) dock = { label: t("tt.enable"), onPress: () => void enable(), testID: "tt-enable" };
  else if (making) dock = { ...goStep, disabled: true };
  else if (target) {
    if (noCopy === "failed") dock = { label: t("tt.copy"), onPress: () => void copy(), testID: "tt-copy", above: <LinkRow testID="tt-nocopy" label={t("tt.yourLink")} value={link} tail={LINK_TAIL} copyLabel={t("tt.copy")} /> };
    else dock = noCopy === "byHand" ? openStep : goStep;
  } else if (lost) dock = { label: t("tt.makeNew"), onPress: () => void askNewLink(way.id, true), testID: "tt-make-new", secondary: true };
  else if (checking) dock = { ...openStep, above: step === "wait" ? waitLine : undefined };
  else if (health === "unreadable" || (connected && show === "steps")) dock = openStep;

  return (
    <GuideScreen testID="tt" title={t("tt.title")} help={help} back={back} action={dock}>
      {dialog}
      <PickerSheet testID="tt-pick" visible={!!picking} search={false} title={t(pickFor.current === "check" ? "tt.checkWhich" : "tt.which")} value={null}
        items={(pickFor.current === "check" ? checkable : choice).map((e) => ({ key: e.id, label: `…${e.tokenHint}`, subtitle: aboutWay(e) }))}
        onSelect={(id) => void (picked.current = id)} onClose={() => setPicking(null)}
        onExited={() => {
          const id = picked.current;
          picked.current = null;
          if (id) void (pickFor.current === "check" ? runCheck(id) : askNewLink(id, false));
        }} />
      <View style={{ gap: space[3] }}>
        {checking || disabled || offWay || badProbe ? null : <T tone="mut">{t(health === "off" && !latest && !replacing ? "tt.introNew" : "tt.introOn")}</T>}
        {(!store.online || failed) && !badProbe ? (
          <Card>
            <StatusNote testID="tt-offline" tone="bad" v="body" action={{ label: t("intake.retry"), onPress: () => void load(), testID: "tt-retry" }}>
              {store.online ? t("tt.failed") : t("tt.offline")}
            </StatusNote>
          </Card>
        ) : null}
        {refused ? <GuideNote testID="tt-refused" tone="bad" text={t(refused.why)} /> : null}
        {fixing ? (
          <Card>
            <View testID="tt-fixing" style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
              <T v="heading" style={{ flex: 1 }}>{t("tt.fixTitle", { tail: linkEnd(way) })}</T>
              <Button testID="tt-fix-cancel" label={t("common.cancel")} variant="secondary" onPress={() => { setFixId(null); setRefused(null); }} />
            </View>
          </Card>
        ) : null}
        {note}
        {replacing ? <GuideNote testID="tt-replace" tone="info" text={t("tt.replace")} /> : null}
        {lost && way ? (
          <Card>
            <View testID="tt-made" style={{ gap: space[2] }}>
              <T v="heading">{t("tt.madeTitle", { date: day(way.rotatedAt ?? way.createdAt ?? new Date(now).toISOString()) })}</T>
              <T>{t("tt.madeText")}</T>
            </View>
          </Card>
        ) : null}
        {disabled || offWay ? (
          <>
            <Card>
              <GuideNote bare testID="tt-disabled" tone="bad" title={t("tt.disabledTitle")} text={offWay && several ? t("tt.brokenOff", { tail: linkEnd(offWay) }) : t("tt.disabled")} />
            </Card>
            <ListGroup testID="tt-menu" inset={space[4]}>{newRow}</ListGroup>
          </>
        ) : checking ? (
          <>
            {checkView}
            {step === "none" ? <ListGroup testID="tt-menu" inset={space[4]}>{newRow}</ListGroup> : null}
          </>
        ) : adding ? (
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
              <T v="heading" style={{ flex: 1 }}>{t("tt.addTitle")}</T>
              <Button testID="tt-add-cancel" label={t("common.cancel")} variant="secondary" onPress={() => { setShow("none"); setRefused(null); }} />
            </View>
          </Card>
        ) : ok ? (
          <>
            <Card>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
                <View style={{ width: size.iconSm, flexShrink: 0 }}>
                  <Icon name="check" s={size.iconSm} />
                </View>
                <T w="semibold" style={{ flex: 1 }}>{t("tt.done")}</T>
                <Button testID="tt-done-show" label={show === "steps" ? t("tt.hide") : t("tt.show")} variant="secondary" onPress={() => setShow(show === "steps" ? "none" : "steps")} />
              </View>
            </Card>
            {stateCard}
            {brokenList}
            <T v="caption" tone="mut">{t("tt.onlyNew")}</T>
          </>
        ) : connected ? (
          <>
            {stateCard}
            {brokenList}
            <ListGroup testID="tt-menu" inset={space[4]}>
              <View testID="tt-show"><ActionRow inGroup icon="eye" label={show === "steps" ? t("tt.hideSteps") : t("tt.showSteps")} onPress={() => setShow(show === "steps" ? "none" : "steps")} /></View>
              <View testID="tt-add"><ActionRow inGroup icon="plus" label={t("tt.add")} onPress={addProfile} /></View>
              {newRow}
            </ListGroup>
          </>
        ) : phase === "fail" && pasting ? why : null}
        {connected || adding ? null : brokenList}
        {stepsShown ? steps : null}
      </View>
    </GuideScreen>
  );
}
