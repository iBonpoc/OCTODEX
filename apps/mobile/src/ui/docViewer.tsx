/**
 * A document on the whole screen — to LOOK at it first (#4821; founder 19.12: «Во многих местах я пытаюсь открыть документ он сразу
 * хочет его печатать»; #2157: «Открыть» — чтобы сначала посмотреть). The web only: the phone keeps the system's own document view
 * (expo-print) and share sheet. DS Б11 «Просмотр документа»: `FullscreenOverlay`; top bar «✕» left, the document's name, «Печать / PDF»
 * right — the only way to the browser's print dialog (there «Save as PDF»; nothing prints by itself). The sheet is the paper itself —
 * A4 (`print.page`, founder 19.12: «Это должен быть четко А4 лист»), in whole pages, fitted to the screen; «Увеличить» — actual size.
 * One host (`DocViewerHost` in the root layout); `showDocument` opens it from any code, like the camera's question.
 */
import { createElement, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Platform, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { component, motion, print as P, space } from "@octo/design-tokens";
import { tFor, useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, IconButton } from "./controls";
import { FullscreenOverlay } from "./overlays";
import { T } from "./primitives";
import { RowView } from "./surfaces";
import { mmToPx, screenHtml, sheetHeight, sheetScale } from "./docViewRule";
import { closeDocument, openedCount, readDocument, subscribeDocument, type ShownDoc } from "./docViewStore";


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
  // #4962 (rule 7): the window is the person's — its buttons speak the app's language; the client's (crew's, supplier's) language is
  // only inside the document. #5378: opened by the client on `/p/` (`doc.lang`) the window is the client's — his language
  const { t: appT } = useI18n();
  const t = doc.lang ? tFor(doc.lang) : appT;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const paper = doc.page ?? P.page;
  const sheetW = Math.round(mmToPx(paper.wMm));
  const pageH = mmToPx(paper.hMm);
  const room = width - 2 * space[3];
  // the sheet is always the paper itself — A4 (founder 19.12: «четко А4 лист»), fitted to the screen; «Увеличить» — its actual size
  const [actual, setActual] = useState(false);
  const [contentH, setContentH] = useState<number | null>(null);
  const k = sheetScale(room, sheetW, actual);
  const h = contentH === null ? pageH : sheetHeight(contentH, pageH);
  const smaller = sheetScale(room, sheetW) < 1;
  const loaded = () => {
    const d = frame.current?.contentDocument;
    if (!d) return;
    d.title = doc.title;
    // #4887: the paper's own height — the body with its margins. Never `documentElement.scrollHeight`: it is at least the
    // frame's current height, so a short invoice opened in a frame stretched by the document before kept two pages
    const b = d.body;
    const m = d.defaultView?.getComputedStyle(b);
    setContentH(Math.ceil(b.getBoundingClientRect().height + (m ? parseFloat(m.marginTop) + parseFloat(m.marginBottom) : 0)));
  };
  const print = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <RowView style={{ minHeight: component.header.bar, paddingHorizontal: space[2], justifyContent: "space-between" }}>
        <IconButton icon="close" label={t("common.close")} onPress={onClose} testID="doc-view-close" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="body" w="semibold" numberOfLines={2} center>
            {doc.title}
          </T>
        </View>
        <Button label={t("doc.view.print")} icon="invoice" variant="secondary" onPress={print} disabled={contentH === null} testID="doc-view-print" />
      </RowView>
      {smaller ? (
        <RowView style={{ justifyContent: "center" }}>
          <Button
            label={actual ? t("doc.view.page") : t("doc.view.zoom")}
            icon={actual ? "pinch" : "expand"}
            variant="ghost"
            onPress={() => setActual((a) => !a)}
            testID="doc-view-mode"
          />
        </RowView>
      ) : null}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space[3] }}>
        {contentH === null ? <ActivityIndicator testID="doc-view-wait" color={c.mut} /> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}>
          <View
            testID="doc-view-sheet"
            style={{ width: sheetW * k, height: h * k, borderWidth: component.hairline, borderColor: c.bd, backgroundColor: P.paper, overflow: "hidden" }}
          >
            <View style={{ width: sheetW, height: h, transform: [{ scale: k }], transformOrigin: "top left" } as object}>
              {createElement("iframe", {
                ref: frame,
                srcDoc: screenHtml(doc.html),
                title: doc.title,
                onLoad: loaded,
                "data-testid": "doc-view-frame",
                style: { width: sheetW, height: h, border: 0, display: "block", background: P.paper },
              })}
            </View>
          </View>
        </ScrollView>
      </ScrollView>
    </View>
  );
}
