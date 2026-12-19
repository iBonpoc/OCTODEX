/**
 * A document on the whole screen — to LOOK at it first (#4821; founder 19.12: «Во многих местах я пытаюсь открыть документ он сразу
 * хочет его печатать»; #2157: «Открыть» — чтобы сначала посмотреть). The web only: the phone keeps the system's own document view
 * (expo-print) and share sheet. DS Б11 «Просмотр документа»: `FullscreenOverlay`; top bar «✕» left, the document's name, «Печать / PDF»
 * right — the only way to the browser's print dialog (there «Save as PDF»; nothing prints by itself). Narrower than the paper (a
 * phone): the document reads at the screen's width, «Лист целиком» shows the whole sheet; wider: the sheet itself (`print.pageWIn`,
 * or the document's wider sheet).
 * One host (`DocViewerHost` in the root layout); `showDocument` opens it from any code, like the camera's question.
 */
import { createElement, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Platform, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { component, motion, print as P, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { tFor } from "@/i18n/translate";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, IconButton } from "./controls";
import { FullscreenOverlay } from "./overlays";
import { T } from "./primitives";
import { RowView } from "./surfaces";
import { docLang, readsAtWidth, screenHtml, sheetScale } from "./docViewRule";
import { closeDocument, openedCount, readDocument, subscribeDocument, type ShownDoc } from "./docViewStore";

/** CSS: px in an inch — a unit, not a design value */
const CSS_PX_PER_IN = 96;

export function DocViewerHost() {
  const doc = useSyncExternalStore(subscribeDocument, readDocument, readDocument);
  // the last document stays drawn while the view fades out; then the window goes — a closed one left in the page would still take
  // Esc from a sheet under it (e2e 513)
  const last = useRef<ShownDoc | null>(null);
  if (doc) last.current = doc;
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (doc) return setLeaving(true);
    const id = setTimeout(() => setLeaving(false), motion.durBase);
    return () => clearTimeout(id);
  }, [doc]);
  if (Platform.OS !== "web" || !(doc || leaving) || !last.current) return null;
  return (
    <FullscreenOverlay key={openedCount()} visible={!!doc} onClose={closeDocument} testID={doc ? "doc-view" : undefined}>
      <DocViewer doc={last.current} onClose={closeDocument} />
    </FullscreenOverlay>
  );
}

function DocViewer({ doc, onClose }: { doc: ShownDoc; onClose: () => void }) {
  const { c } = useTheme();
  const app = useI18n().t;
  const lang = doc.lang ?? docLang(doc.html);
  const t = lang ? tFor(lang) : app;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const room = width - 2 * space[3];
  const baseW = Math.round((doc.pageWIn ?? P.pageWIn) * CSS_PX_PER_IN);
  const narrow = readsAtWidth(room, baseW);
  // a phone: read at the screen's width (the text keeps its size); «Лист целиком» — the whole sheet, fitted
  const [whole, setWhole] = useState(false);
  const reading = narrow && !whole;
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const sheetW = reading ? room : (size?.w ?? baseW);
  const k = reading ? 1 : sheetScale(room, sheetW);
  const loaded = () => {
    const d = frame.current?.contentDocument;
    if (!d) return;
    d.title = doc.title;
    const el = d.documentElement;
    setSize({ w: reading ? room : Math.max(baseW, el.scrollWidth), h: el.scrollHeight });
  };
  const switchView = () => {
    setSize(null);
    setWhole((w) => !w);
  };
  const print = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };
  const h = size?.h ?? 0;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <RowView style={{ minHeight: component.header.bar, paddingHorizontal: space[2], justifyContent: "space-between" }}>
        <IconButton icon="close" label={t("common.close")} onPress={onClose} testID="doc-view-close" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="body" w="semibold" numberOfLines={2} center>
            {doc.title}
          </T>
        </View>
        <Button label={t("doc.view.print")} icon="invoice" variant="secondary" onPress={print} disabled={!size} testID="doc-view-print" />
      </RowView>
      {narrow ? (
        <RowView style={{ justifyContent: "center" }}>
          <Button
            label={whole ? t("doc.view.read") : t("doc.view.page")}
            icon="expand"
            variant="ghost"
            onPress={switchView}
            testID="doc-view-mode"
          />
        </RowView>
      ) : null}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space[3], alignItems: "center" }}>
        {!size ? <ActivityIndicator testID="doc-view-wait" color={c.mut} /> : null}
        <View
          testID="doc-view-sheet"
          style={{ width: sheetW * k, height: h * k, borderWidth: component.hairline, borderColor: c.bd, backgroundColor: P.paper, overflow: "hidden" }}
        >
          <View style={{ width: sheetW, height: h, transform: [{ scale: k }], transformOrigin: "top left" } as object}>
            {createElement("iframe", {
              key: reading ? "read" : "page",
              ref: frame,
              srcDoc: screenHtml(doc.html, reading ? `${space[3]}px` : undefined),
              title: doc.title,
              onLoad: loaded,
              "data-testid": "doc-view-frame",
              style: { width: sheetW, height: h, border: 0, display: "block", background: P.paper },
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
