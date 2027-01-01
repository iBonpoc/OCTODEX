/**
 * «Компания → Лиды → Thumbtack», /company/intake/thumbtack (#5582; DS §8.14): the contractor pastes one link on Thumbtack's «Create a webhook» page, and
 * leads come into GoRix by themselves. The link is made by the server when the steps are opened and kept on the phone only
 * until the first request comes by it; «Работает» is said by the server's mark of that request, never by a press.
 * The director (owner / admin) connects; the office sees the state, without buttons; the technician has no way here.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { Redirect, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { usePersistentState } from "@/data/persist";
import { useAuth } from "@/cloud/auth";
import { useI18n } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { createEndpoint, listEndpoints, listEvents, listSignals, oldLink, rotateEndpoint } from "@/cloud/intakeSettings";
import type { IntakeEndpoint, IntakeEvent, IntakeSignal, OldLink } from "@/features/intakeSettings";
import {
  cameSince, connectionOf, lastLeadEvent, latestSignal, LINK_TAIL, linkSpent, needsLink, phaseOf, POLL_MS, staleDays, THUMBTACK_PAGE,
  thumbtackEndpoints, thumbtackSource, WAIT_MS, webhookLink, type SavedLink, type Way,
} from "@/features/thumbtack";
import { THUMBTACK_PREFIX } from "@/features/thumbtackKey";
import { CHECK_MARKS, PICTURES, type PagePicture } from "@/features/thumbtackPictures";
import { Button } from "@/ui/controls";
import { useConfirm } from "@/ui/confirmDialog";
import { ListGroup } from "@/ui/groupedList";
import { GuideNote, GuidePicture, GuideStep, LinkRow, strong, WaitNote, type GuideMark } from "@/ui/guideStep";
import { ActionRow } from "@/ui/multiValueField";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { Card, CardList, Empty } from "@/ui/surfaces";
import { GuideScreen } from "@/ui/templates";

interface Loaded {
  endpoints: IntakeEndpoint[];
  signals: IntakeSignal[];
  events: IntakeEvent[];
  /** the link before each Thumbtack way in (owner / admin) */
  old: Record<string, OldLink["state"]>;
}

/** `/company/intake/<provider>`: a service that is set up by steps of its own; so far one */
export default function IntakeProvider() {
  const { provider } = useLocalSearchParams<{ provider: string }>();
  return provider === "thumbtack" ? <Thumbtack /> : <Redirect href="/company/intake" />;
}

function Thumbtack() {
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
  const [noCopy, setNoCopy] = useState(false);
  const [show, setShow] = useState<"none" | "steps" | "add">("none");
  /** «Не приходят? Проверить»: waiting for something newer than what was there */
  const [check, setCheck] = useState<{ baseline?: string; openedAt: number } | null>(null);
  /** what came while this screen waited — «Работает» with «К лидам» */
  const [arrived, setArrived] = useState<IntakeSignal | null>(null);
  const latch = useRef(false);

  const load = useCallback(async () => {
    if (!cloud || !companyId) return;
    try {
      const [signals, events, endpoints] = await Promise.all([
        listSignals(companyId),
        listEvents(companyId),
        director ? listEndpoints(companyId) : Promise.resolve([]),
      ]);
      const old = Object.fromEntries(await Promise.all(thumbtackEndpoints(endpoints, source?.id).map(async (e) => [e.id, (await oldLink(e.id)).state] as const)));
      setData({ signals, events, endpoints, old });
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setNow(Date.now());
  }, [cloud, companyId, director, source?.id]);

  // on coming to the screen and back to the app (Thumbtack's window closed, the tab switched back)
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && void load());
    return () => sub.remove();
  }, [load]);

  const mine = director ? thumbtackEndpoints(data?.endpoints ?? [], source?.id) : [];
  const ids = director ? mine.map((e) => e.id) : null;
  const ways: Way[] = mine.map((e) => ({ id: e.id, rotatedAt: e.rotatedAt, old: data?.old[e.id] ?? "none" }));
  const lastLead = lastLeadEvent(data?.events ?? [], ids);
  const leadAt = lastLead?.at ?? latestSignal(data?.signals ?? [], ids, "lead")?.at;
  const days = staleDays(leadAt, now);
  const { health, latest, wayId } = connectionOf({ ways, signals: data?.signals ?? [], all: !director, stale: days !== null });
  // the link kept on this phone, when it is of the way in the state is about (or of any, when the state names none)
  const target = saved && mine.some((e) => e.id === saved.endpointId) && (!wayId || saved.endpointId === wayId || health === "off" || health === "working" || health === "stale") ? saved : null;

  // the first request by the saved link has come: the link leaves the phone
  const targetCame = target ? latestSignal(data?.signals ?? [], [target.endpointId]) : undefined;
  const spent = !!target && linkSpent(target, data?.signals ?? [], ways);
  useEffect(() => {
    if (!spent || !targetCame || !target) return;
    // long after it was opened — no «just came»: the screen simply says how the connection is
    if (targetCame.kind !== "unknown" && target.openedAt && Date.now() - target.openedAt < WAIT_MS * 5) setArrived(targetCame);
    setSaved(null);
    setShow("none");
    setCheck(null);
    setNoCopy(false);
  }, [spent]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!check || !cameSince(latest, check.baseline) || latest.kind === "unknown") return;
    setArrived(latest);
    setCheck(null);
  }, [latest?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  // the link is made when the steps are opened, so that «Скопировать и открыть» is one press
  const wantLink = director && !!data && !failed && savedReady && !!source && !target && (needsLink(health) || show === "add") && store.online;
  const makeLink = useCallback(async () => {
    if (!companyId || !source || latch.current) return;
    latch.current = true;
    try {
      // a way in nothing has come by is used again (its old link keeps working until the first request by the new one)
      const spare = mine.find((e) => e.id === wayId) ?? mine.find((e) => e.enabled && !latestSignal(data?.signals ?? [], [e.id]));
      // «one more profile» never takes the way in that already works
      const own = show === "add" ? mine.find((e) => e.enabled && !latestSignal(data?.signals ?? [], [e.id])) : spare;
      const r = own ? await rotateEndpoint(own.id, { keepOld: true }) : await createEndpoint(companyId, "webhook", source.id);
      const next = { endpointId: r.id, token: r.token };
      setSaved(next);
      await load();
    } catch {
      setFailed(true);
    } finally {
      latch.current = false;
    }
  }, [companyId, source, mine, data, load, setSaved, show, wayId]);
  useEffect(() => {
    if (wantLink) void makeLink();
  }, [wantLink]); // eslint-disable-line react-hooks/exhaustive-deps

  // while something is awaited the server is asked every few seconds
  const waiting = director && !!data && (!!check || !!target || (health !== "working" && health !== "stale"));
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(id);
  }, [waiting, load]);

  if (!cloud || !companyId) {
    return (
      <GuideScreen testID="tt" title={t("tt.title")} help={help} back={back}>
        <View testID="tt-cloud-only">
          <Empty icon="inbox" title={t("tt.cloudOnly")} hint={t("intake.set.cloudOnlyHint")} />
        </View>
      </GuideScreen>
    );
  }
  if (!data || (director && !source)) {
    return (
      <GuideScreen testID="tt" title={t("tt.title")} help={help} back={back}>
        <View testID={failed ? "tt-failed" : "tt-loading"}>
          {failed ? (
            <Empty icon="alert" title={store.online ? t("tt.failed") : t("tt.offline")} action={<Button label={t("intake.retry")} variant="secondary" onPress={() => load()} />} />
          ) : data ? (
            <Empty icon="alert" title={t("tt.noSource")} hint={t("tt.noSourceHint")} />
          ) : (
            <Empty icon="clock" title={t("portal.loading")} />
          )}
        </View>
      </GuideScreen>
    );
  }

  const link = target ? webhookLink(target.token) : "";
  const when = (iso: string) => {
    const d = day(iso);
    return d === day(new Date(now).toISOString()) ? t("tt.today", { time: time(iso) }) : `${d} ${time(iso)}`;
  };

  const copy = async () => {
    let ok = false;
    try {
      ok = !!link && (await Clipboard.setStringAsync(link)) !== false;
    } catch {
      ok = false;
    }
    setNoCopy(!ok);
    toast.show(ok ? t("tt.copied") : t("tt.noCopy"), undefined, ok ? undefined : { tone: "bad" });
    return ok;
  };
  const open = () => {
    const at = Date.now();
    setNow(at);
    if (check) setCheck({ ...check, openedAt: at });
    else if (target) setSaved({ ...target, openedAt: at });
    // a phone: the system's browser over the app; the web: a new tab
    void WebBrowser.openBrowserAsync(THUMBTACK_PAGE).then(() => void load()).catch(() => {});
  };
  const go = async () => {
    if (await copy()) open();
  };
  const newLink = async () => {
    const ep = mine.find((e) => e.id === latest?.endpointId);
    if (!ep) return;
    const yes = await ask({
      title: t("tt.newAsk"),
      text: t("tt.newAskText"),
      testID: "tt-new-ask",
      actions: [
        { key: "no", label: t("common.cancel"), tone: "cancel" },
        { key: "yes", label: t("tt.make"), tone: "danger" },
      ],
    });
    if (yes !== "yes") return;
    if (!store.online) return toast.show(t("tt.offline"), undefined, { tone: "bad" });
    try {
      const baseline = latestSignal(data.signals, [ep.id])?.at;
      const r = await rotateEndpoint(ep.id, { keepOld: true });
      const next = { endpointId: r.id, token: r.token, baseline };
      setSaved(next);
      setShow("none");
      setArrived(null);
      await load();
    } catch {
      toast.show(t("intake.set.failed"), undefined, { tone: "bad" });
    }
  };

  const ok = !!arrived && (health === "working" || health === "stale");
  const connected = health === "working" || health === "stale";
  /** the new link is to be pasted (or nothing is connected yet): the steps with the link, the button at the bottom */
  const pasting = health === "off" || health === "dead" || health === "viaOld" || health === "renew";
  const phase = phaseOf(check ? check.openedAt || undefined : target?.openedAt, now);
  const checking = connected && !!check;
  const withLink = !!target && (pasting || (connected && show === "add"));
  const stepsShown = director && (pasting || health === "unreadable" || checking || (connected && show !== "none"));
  const picture = () => toast.show(director && stepsShown ? t("tt.picture") : t("tt.pictureOnly"));
  const shot = (p: PagePicture, alt: string, marked?: GuideMark[]) => (
    <GuidePicture source={p.source} ratio={p.ratio} rings={p.rings} marks={marked} alt={alt} onPress={picture} />
  );

  const steps = (
    <View testID="tt-steps" style={{ gap: space[3] }}>
      <View style={{ gap: space[1] }}>
        <T v="heading">{t("tt.howTitle")}</T>
        <T>{t("tt.howSee")}</T>
        <T v="caption" tone="mut">{t("tt.howSign")}</T>
      </View>
      <GuideStep n={1} title={t("tt.s1")}>
        {withLink ? <LinkRow testID="tt-link" label={t("tt.yourLink")} value={link} tail={LINK_TAIL} copyLabel={t("tt.copy")} onCopy={() => void copy()} /> : null}
        {shot(PICTURES.link, t("tt.alt.link"))}
        <T>{strong(t(withLink ? "tt.paste" : "tt.pasted"))}</T>
      </GuideStep>
      <GuideStep skip title={t("tt.skip")}>{shot(PICTURES.auth, t("tt.alt.auth"))}</GuideStep>
      <GuideStep n={2} title={t("tt.s2")}>{shot(PICTURES.business, t("tt.alt.business"))}</GuideStep>
      <GuideStep n={3} title={t("tt.s3")}>
        {shot(PICTURES.checks, t("tt.alt.checks"), CHECK_MARKS.map((m) => ({ ...m, label: t(m.yes ? "tt.mark" : "tt.noMark") })))}
      </GuideStep>
      <GuideStep skip title={t("tt.skip")}>
        {shot(PICTURES.status, t("tt.alt.status"))}
        <T>{strong(t("tt.enabled"))}</T>
      </GuideStep>
      <GuideStep n={4} title={t("tt.s4")}>{shot(PICTURES.create, t("tt.alt.create"))}</GuideStep>
      <GuideStep n={5} title={t("tt.s5")} />
    </View>
  );

  const why = (
    <Card>
      <View testID="tt-why" style={{ gap: space[2] }}>
        <T v="heading">{t("tt.whyTitle")}</T>
        {([1, 2, 3, 4, 5] as const).map((n) => (
          <View key={n} style={{ flexDirection: "row", gap: space[2] }}>
            <T>•</T>
            <T style={{ flex: 1 }}>{strong(t(`tt.why${n}`))}</T>
          </View>
        ))}
      </View>
    </Card>
  );

  /** the state in words, for the office and above the steps for the director; the way out is the button at the bottom */
  const note = health === "renew" || health === "dead" || health === "viaOld" ? (
    <GuideNote testID={`tt-note-${health}`} tone={health === "dead" ? "bad" : health === "viaOld" ? "warn" : "info"} text={t(`tt.${health}`)} />
  ) : health === "unreadable" ? (
    <GuideNote testID="tt-note-unreadable" tone="warn" title={t("tt.unreadableTitle")} text={t("tt.unreadable")} />
  ) : null;

  const stateCard = (
    <Card>
      <View testID="tt-state" style={{ gap: space[3] }}>
        {health === "stale" ? (
          <StatusNote
            testID="tt-stale"
            tone="warn"
            v="heading"
            action={director && !check ? { label: t("tt.check"), testID: "tt-check", onPress: () => { setCheck({ baseline: latest?.at, openedAt: 0 }); setShow("none"); setArrived(null); } } : undefined}
          >
            {tn("tt.stale", days ?? 0)}
          </StatusNote>
        ) : (
          <StatusNote testID="tt-working" tone="ok" v="heading">{t("tt.working")}</StatusNote>
        )}
        {lastLead && !ok ? (
          <Card inner onPress={director ? () => router.push(`/lead/${lastLead.leadId}`) : undefined} accessibilityLabel={`${t("tt.lastLead")}: ${lastLead.name ?? ""}`}>
            <View testID="tt-last-lead">
              <T v="caption" tone="mut">{health === "stale" ? t("tt.lastLead") : `${t("tt.lastLead")} · ${when(lastLead.at)}`}</T>
              <T w="semibold">{lastLead.name || lastLead.phone || t("intake.set.noName")}</T>
            </View>
          </Card>
        ) : latest ? (
          <T>{t(latest.kind === "lead" ? "tt.gotLead" : "tt.gotCheck", { when: when((arrived ?? latest).at) })}</T>
        ) : null}
      </View>
    </Card>
  );

  const retryNote = !store.online || failed ? (
    <Card>
      <StatusNote testID="tt-offline" tone="bad" v="body" action={{ label: t("intake.retry"), onPress: () => void load(), testID: "tt-retry" }}>
        {store.online ? t("tt.failed") : t("tt.offline")}
      </StatusNote>
    </Card>
  ) : null;

  /* ---- the panel at the bottom: a line about what is going on, and the screen's one button ---- */
  const waitLine = <WaitNote testID="tt-waiting" label={t("tt.waiting")} />;
  const lateLine = <GuideNote bare testID="tt-late" tone="warn" text={t("tt.late")} />;
  const openStep = { label: t("tt.open"), onPress: open, testID: "tt-open" };
  let dock: { above?: ReactNode; label: string; onPress: () => void; testID: string; secondary?: boolean } | null = null;
  if (director) {
    if (ok) dock = { label: t("tt.toLeads"), onPress: () => router.push("/leads"), testID: "tt-to-leads" };
    else if (checking) dock = { ...openStep, above: phase === "wait" ? waitLine : lateLine };
    else if (health === "unreadable" || (connected && show === "steps")) dock = openStep;
    else if (pasting || (connected && show === "add")) {
      if (noCopy && link) dock = { ...openStep, above: <LinkRow testID="tt-nocopy" label={t("tt.yourLink")} value={link} tail={LINK_TAIL} copyLabel={t("tt.copy")} copyText onCopy={() => void copy()} /> };
      else if (phase === "wait") dock = { above: waitLine, label: t("tt.again"), onPress: () => void go(), testID: "tt-go", secondary: true };
      else if (phase === "fail") dock = { ...openStep, above: lateLine };
      else dock = { label: t("tt.go"), onPress: () => void go(), testID: "tt-go" };
    }
  }
  /** nothing to paste yet: the link is still being made */
  const noLink = pasting && !link && !checking;

  return (
    <GuideScreen testID="tt" title={t("tt.title")} help={help} back={back} action={dock ? { ...dock, disabled: noLink && dock.testID === "tt-go" } : null}>
      {dialog}
      <CardList>
        <T tone="mut">{t(health === "off" ? "tt.introNew" : "tt.introOn")}</T>
        {retryNote}
        {note}
        {ok ? (
          <>
            <Card>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
                <T w="semibold" style={{ flex: 1 }}>{t("tt.done")}</T>
                <Button testID="tt-done-show" label={show === "steps" ? t("tt.hide") : t("tt.show")} variant="secondary" onPress={() => setShow(show === "steps" ? "none" : "steps")} />
              </View>
            </Card>
            {stateCard}
          </>
        ) : connected ? (
          <>
            {checking ? why : stateCard}
            {director && !checking ? (
              <ListGroup testID="tt-menu">
                <View testID="tt-show"><ActionRow inGroup label={show === "steps" ? t("tt.hideSteps") : t("tt.showSteps")} onPress={() => setShow(show === "steps" ? "none" : "steps")} /></View>
                <View testID="tt-add"><ActionRow inGroup label={t("tt.add")} onPress={() => { setNoCopy(false); setShow("add"); }} /></View>
                <View testID="tt-new"><ActionRow inGroup tone="bad" label={t("tt.newLink")} hint={t("tt.newLinkHint")} onPress={() => void newLink()} /></View>
              </ListGroup>
            ) : null}
          </>
        ) : health === "off" ? (
          director ? (
            phase === "fail" ? why : null
          ) : (
            <Card>
              <View testID="tt-off" style={{ gap: space[1] }}>
                <T v="heading">{t("tt.off")}</T>
              </View>
            </Card>
          )
        ) : phase === "fail" && health !== "unreadable" ? why : null}
        {!director ? <T v="caption" tone="mut">{t("tt.owner")}</T> : null}
        {stepsShown ? steps : null}
      </CardList>
    </GuideScreen>
  );
}
