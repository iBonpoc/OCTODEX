import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { motion, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { Button, Segmented } from "@/ui/controls";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Card, Empty, SectionTitle, SyncBadge } from "@/ui/surfaces";
import { EmptyFilter, EmptySearch, LoadFailed, NotFound, PageNotFound } from "@/ui/emptyStates";
import { DemoBadge } from "@/features/DemoBadgeView";
import { StatusNote } from "@/ui/statusNote";
import { Banner } from "@/ui/banner";
import { CrashView } from "@/features/CrashScreen";
import { SECTIONS } from "./registry";
import { localUndo, TOO_LATE, whenLate } from "@/data/undo";
import { QueueLine } from "@/ui/queueLine";
import { Skeleton, useSkeleton, type SkeletonShape } from "@/ui/skeleton";
import { queueLine } from "@/ui/queueLineRules";
import { SignaturePad } from "@/features/SignaturePad";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";

/** Notices (DS §15): a toast, a toast with «Отменить» for 5 seconds, the «no network» badge. Each one is live. */
export function NoticesSection() {
  const { t } = useI18n();
  const toast = useToast();
  const { online, setOnline, mode } = useStore();
  const cloud = mode === "cloud";
  const was = useRef<boolean | null>(null); // the network value before this screen changed it (null: not changed here)
  const onlineNow = useRef(online);
  onlineNow.current = online;
  const s = SECTIONS.find((x) => x.id === "notices")!;
  const [undone, setUndone] = useState(0);
  const [pressed, setPressed] = useState<string | null>(null);
  const [infoShown, setInfoShown] = useState(true);
  const bannerToast = useToast();
  const [compactShown, setCompactShown] = useState(true);
  // leaving the screen puts the network back — only if this screen changed it (the demo queue must not be reset otherwise)
  useEffect(() => () => { if (was.current !== null) void setOnline(was.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View testID="showcase-notices" style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      {/* DS §13 (Н-65): the empty states, one wording each; the lists take them in later steps */}
      <View testID="showcase-states" style={{ gap: space[3] }}>
        <T v="heading">{t("ds.state.title")}</T>
        <T v="caption" tone="mut">{t("ds.state.hint")}</T>
        <Empty
          icon="invoice"
          title={t("ds.state.noneTitle")}
          hint={t("ds.state.noneHint")}
          testID="showcase-state-none"
          action={<Button label={t("ds.state.noneBtn")} onPress={() => setPressed(t("ds.state.noneBtn"))} />}
        />
        <EmptyFilter testID="showcase-state-filter" onReset={() => setPressed(t("empty.filterReset"))} />
        <EmptySearch testID="showcase-state-search" q="Roof" inAll={{ n: 3, onShow: () => setPressed(t("empty.searchAll", { n: 3 })) }} />
        <EmptySearch testID="showcase-state-search-filter" q="Roof" inFilter={{ onShowAll: () => setPressed(t("ui.emptySearch.showAll")) }} />
        <NotFound testID="showcase-state-notfound" title={t("ds.state.notFoundTitle")} listLabel={t("ds.state.notFoundBtn")} onList={() => setPressed(t("ds.state.notFoundBtn"))} />
        <PageNotFound testID="showcase-state-page" />
        <LoadFailed testID="showcase-state-load-failed" onRetry={async () => setPressed(t("load.failed.retry"))} />
        <View testID="showcase-state-pressed">
          <T v="caption">{pressed ? t("ds.state.pressed", { name: pressed }) : t("ds.hap.none")}</T>
        </View>
      </View>
      {/* DS §13 «Скелетон» (#5132): the shapes, and the live clock — 300 ms of nothing, then at least 500 ms */}
      <SkeletonSample />
      {/* DS Б9, §15.3 (#957): the screen's state — one banner, the tone's icon + words, one action; «✕» only on info */}
      {/* DS §13 «Экран сбоя» (#1555): what the root's ErrorBoundary draws when the app itself fails */}
      <Card>
        <View testID="showcase-crash" style={{ gap: space[3] }}>
          <T v="heading">{t("ds.crash.title")}</T>
          <T v="caption" tone="mut">{t("ds.crash.hint")}</T>
          <CrashView t={t} onRetry={() => setPressed(t("crash.retry"))} onRestart={() => setPressed(t("crash.restart"))} />
        </View>
      </Card>
      <Card>
        <View testID="showcase-banners" style={{ gap: space[3] }}>
          <T v="heading">{t("ds.banner.title")}</T>
          <T v="caption" tone="mut">{t("ds.banner.hint")}</T>
          <Banner tone="warn" testID="showcase-banner-warn" title={t("ds.banner.warnTitle")} hint={t("ds.banner.warnHint")} action={{ label: t("ds.banner.warnBtn"), onPress: () => setPressed(t("ds.banner.warnBtn")) }} />
          {/* #5562 (Б9): two words — equal halves under the text, the decision left, the action right */}
          <Banner tone="warn" testID="showcase-banner-pair" title={t("ds.banner.compactTitle")} hint={t("ds.banner.compactHint")} action={{ label: t("ds.banner.compactBtn"), onPress: () => setPressed(t("ds.banner.compactBtn")) }} dismiss={{ label: t("ds.banner.dismiss"), onPress: () => setPressed(t("ds.banner.dismiss")) }} />
          {/* #4403 (§15.3): compact with `wordsInMenu` — the words in «⋯» at every width, a press on the line is the action: the title
              with its count stays whole (the estimate editor's «Нет цены: 1 · себестоимости: 2», #5146: `facts` — each count keeps whole) */}
          <Banner
            tone="warn"
            compact
            wordsInMenu
            testID="showcase-banner-words-in-menu"
            title={`${t("est5146.noPrice", { n: 1 })} · ${t("est5146.noCost", { n: 2 })}`}
            facts={[t("est5146.noPrice", { n: 1 }), t("est5146.noCostAfter", { n: 2 })]}
            action={{ label: t("est.np.action"), onPress: () => setPressed(t("est.np.action")) }}
          />
          {/* #5314 (§15.3): a short title and one short word — the word beside it on the phone too */}
          <Banner tone="info" compact wordBeside testID="showcase-banner-word-beside" title={t("ds.banner.besideTitle")} action={{ label: t("ds.banner.besideBtn"), onPress: () => setPressed(t("ds.banner.besideBtn")) }} />
          {/* #4028 (§15.3): one line 44 over a busy screen; the warn is put away by a decision («Так задумано»), on the phone in «⋯» */}
          {compactShown ? (
            <Banner
              tone="warn"
              compact
              testID="showcase-banner-compact"
              title={t("ds.banner.compactTitle")}
              hint={t("ds.banner.compactHint")}
              action={{ label: t("ds.banner.compactBtn"), icon: "camera", onPress: () => setPressed(t("ds.banner.compactBtn")) }}
              dismiss={{
                label: t("ds.banner.dismiss"),
                onPress: () => {
                  // rule 5: the decision is a step that can be taken back — the toast «Вернуть» (the screen keeps it on the object)
                  setCompactShown(false);
                  bannerToast.show(t("ds.banner.dismissed"), localUndo(() => setCompactShown(true)));
                },
              }}
            />
          ) : (
            <View testID="showcase-banner-dismissed" style={{ gap: space[2] }}>
              <T v="caption" tone="mut">{t("ds.banner.dismissed")}</T>
              <View style={{ alignSelf: "flex-start" }}>
                <Button label={t("ds.banner.show")} variant="secondary" onPress={() => setCompactShown(true)} />
              </View>
            </View>
          )}
          {/* #1912 (DS §15.3а): the strip a ready over-the-air update (the web: another build of the site, #3227) shows under every header */}
          <Banner tone="info" testID="showcase-update-bar" title={t("upd.ready.title")} hint={t("upd.ready.hint")} action={{ label: t("upd.apply"), onPress: () => setPressed(t("upd.apply")) }} onClose={() => setPressed("✕")} />
          <Banner tone="info" testID="showcase-update-applying" title={t("upd.applying")} />
          <Banner tone="warn" testID="showcase-update-needs-build" title={t("upd.needsBuild.title")} hint={t("upd.needsBuild.hint")} />
          {infoShown ? (
            <Banner tone="info" testID="showcase-banner-info" title={t("ds.banner.infoTitle")} hint={t("ds.banner.infoHint")} onClose={() => setInfoShown(false)} />
          ) : (
            <View testID="showcase-banner-closed" style={{ gap: space[2] }}>
              <T v="caption" tone="mut">{t("ds.banner.closed")}</T>
              <View style={{ alignSelf: "flex-start" }}>
                <Button label={t("ds.banner.show")} variant="secondary" onPress={() => setInfoShown(true)} />
              </View>
            </View>
          )}
        </View>
      </Card>
      {/* DS §3.1 п.2 (#1386): a text in a status colour — the tone's icon, then the words; never the colour alone */}
      <Card>
        <T v="heading">{t("ds.status.title")}</T>
        <T v="caption" tone="mut">{t("ds.status.hint")}</T>
        <View testID="showcase-status-notes" style={{ gap: space[2] }}>
          <StatusNote tone="ok" testID="showcase-status-ok">{t("ds.status.ok")}</StatusNote>
          <StatusNote tone="info" testID="showcase-status-info">{t("ds.status.info")}</StatusNote>
          <StatusNote tone="warn" testID="showcase-status-warn">{t("ds.status.warn")}</StatusNote>
          <StatusNote tone="bad" v="body" testID="showcase-status-bad">{t("ds.status.bad")}</StatusNote>
          <StatusNote tone="bad" v="body" action={{ label: t("c5105.open"), onPress: () => toast.show(t("ds.note.toastText")), testID: "showcase-status-action" }}>{t("ds.status.bad")}</StatusNote>
        </View>
      </Card>
      <Card>
        <T v="heading">{t("ds.note.toast")}</T>
        <T v="caption" tone="mut">{t("ds.note.toastHint")}</T>
        <View testID="showcase-note-toast">
          <Button label={t("ds.note.toastShow")} variant="secondary" onPress={() => toast.show(t("ds.note.toastText"))} />
        </View>
      </Card>
      <Card>
        <T v="heading">{t("ds.note.undo")}</T>
        <T v="caption" tone="mut">{t("ds.note.undoHint", { s: motion.toastUndoMs / 1000 })}</T>
        <View testID="showcase-note-undo">
          <Button label={t("ds.note.undoShow")} variant="secondary" onPress={() => toast.show(t("ds.note.undoText"), localUndo(() => setUndone((n) => n + 1)))} />
        </View>
        {/* the button's own word when the thing is not taken back but shown (#5516) */}
        <View testID="showcase-note-act">
          <Button label={t("est5516.show")} variant="secondary" onPress={() => toast.show(t("est5516.hidden", { name: "Dumpster" }), localUndo(() => setUndone((n) => n + 1)), { act: t("est5516.show") })} />
        </View>
        <View testID="showcase-note-undone">
          <T v="body">{t("ds.note.undone", { n: undone })}</T>
        </View>
      </Card>
      {/* #5478 (DS Б8): three actions in a row — one toast, the last one; swipe it aside */}
      <Card>
        <T v="heading">{t("ds.note.stack")}</T>
        <T v="caption" tone="mut">{t("ds.note.stackHint", { s: motion.toastUndoMs / 1000 })}</T>
        <View testID="showcase-note-stack">
          <Button
            label={t("ds.note.stackShow")}
            variant="secondary"
            onPress={() => [1, 2, 3].forEach((n) => toast.show(t("ds.note.stackText", { n }), localUndo(() => setUndone((k) => k + 1))))}
          />
        </View>
      </Card>
      {/* #5478: a refusal over «Вернуть» on the same plate; a «Вернуть» that says in its own words why it is too late */}
      <Card>
        <T v="heading">{t("ds.note.refuse")}</T>
        <View testID="showcase-note-refuse">
          <Button label={t("ds.note.refuse")} variant="secondary" onPress={() => toast.show(t("ds.note.refuseText"), undefined, { tone: "bad" })} />
        </View>
        <View testID="showcase-note-own-late">
          <Button
            label={t("ds.note.ownLate")}
            variant="secondary"
            onPress={() => toast.show(t("ds.note.lateText"), whenLate(TOO_LATE, () => toast.show(t("ds.note.ownLateText"), undefined, { tone: "bad" })))}
          />
        </View>
      </Card>
      {/* #2214 (DS §15.3б): the offline queue's line — the live one sits over the tab bar; here its three states, fixed */}
      <Card>
        <T v="heading">{t("ds.note.queue")}</T>
        <T v="caption" tone="mut">{t("ds.note.queueHint")}</T>
        <View testID="showcase-queue-line" style={{ gap: space[2] }}>
          <QueueLine say={queueLine("sending", 3)} />
          <QueueLine say={queueLine("offline", 2)} />
          <QueueLine say={queueLine("offline", 0)} />
        </View>
      </Card>
      {/* #2215: the smooth pen — draw slowly and fast; «Отменить штрих» takes the last stroke back; nothing is saved here */}
      <Card>
        <T v="heading">{t("ds.note.sign")}</T>
        <T v="caption" tone="mut">{t("ds.note.signHint")}</T>
        <View testID="showcase-signature">
          {/* the swipe back would take the stroke (#2329), as on every signature field */}
          <StackBackGestureOff />
          <SignaturePad consent={null} onConfirm={() => setPressed(t("visit.confirmSign"))} />
        </View>
      </Card>
      {/* #1193 п.6 (DS §15.2): «Отменить» that is too late — the thing was changed since: nothing is taken back, the toast says so */}
      <Card>
        <T v="heading">{t("ds.note.late")}</T>
        <T v="caption" tone="mut">{t("ds.note.lateHint")}</T>
        <View testID="showcase-note-late">
          <Button label={t("ds.note.lateShow")} variant="secondary" onPress={() => toast.show(t("ds.note.lateText"), TOO_LATE)} />
        </View>
      </Card>
      <Card>
        <T v="heading">{t("ds.note.offline")}</T>
        <T v="caption" tone="mut">{t("ds.note.offlineHint")}</T>
        {cloud ? null : (
          <View testID="showcase-note-offline">
            <Button
              label={online ? t("ds.note.offlineOn") : t("ds.note.offlineOff")}
              variant="secondary"
              onPress={() => {
                if (was.current === null) was.current = onlineNow.current;
                void setOnline(!online);
              }}
            />
          </View>
        )}
        <View testID="showcase-note-badge" style={{ minHeight: space[6] }}>
          <SyncBadge />
        </View>
      </Card>
      <Card>
        <T v="heading">{t("ds.note.demo")}</T>
        <T v="caption" tone="mut">{t("ds.note.demoHint")}</T>
        <View testID="showcase-note-demo">
          <DemoBadge always />
        </View>
      </Card>
    </View>
  );
}

function SkeletonSample() {
  const { t } = useI18n();
  const [shape, setShape] = useState<SkeletonShape>("list");
  const [waiting, setWaiting] = useState(false);
  const phase = useSkeleton(waiting);
  // the sample's «answer» comes after one pulse
  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => setWaiting(false), motion.skeletonCycle);
    return () => clearTimeout(id);
  }, [waiting]);
  return (
    <View testID="showcase-skeleton" style={{ gap: space[3] }}>
      <T v="heading">{t("ds.skel.title")}</T>
      <T v="caption" tone="mut">{t("ds.skel.hint")}</T>
      <Segmented<SkeletonShape>
        testID="showcase-skeleton-shape"
        value={shape}
        onChange={setShape}
        items={[
          { key: "list", label: t("ds.skel.list") },
          { key: "overview", label: t("ds.skel.overview") },
          { key: "page", label: t("ds.skel.page") },
        ]}
      />
      <Button label={t("ds.skel.replay")} variant="secondary" onPress={() => setWaiting(true)} testID="showcase-skeleton-play" />
      {phase === "content" ? (
        <Skeleton shape={shape} label={t("brand.boot.loading")} testID="showcase-skeleton-still" />
      ) : phase === "skeleton" ? (
        <Skeleton shape={shape} label={t("brand.boot.loading")} testID="showcase-skeleton-live" />
      ) : null}
    </View>
  );
}
