/**
 * A document on the whole screen — to LOOK at it first (#4821; founder 19.12: «Во многих местах я пытаюсь открыть документ он сразу
 * хочет его печатать»; #2157: «Открыть» — чтобы сначала посмотреть). The web only: the phone keeps the system's own document view
 * (expo-print) and share sheet. DS Б11 «Просмотр документа»: `FullscreenOverlay`; top bar «Закрыть» left, the document's name, «Печать / PDF»
 * right — the only way to the browser's print dialog (there «Save as PDF»; nothing prints by itself). The sheet is the paper's own
 * width (`print.pageWIn`, or the document's wider sheet), fitted to the screen; a press on it — actual size and back.
 * One host (`DocViewerHost` in the root layout); `showDocument` opens it from any code, like the camera's question.
 */
import { createElement, useRef, useState, useSyncExternalStore } from "react";
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { component, print as P, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { tFor } from "@/i18n/translate";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "./controls";
import { FullscreenOverlay } from "./overlays";
import { T } from "./primitives";
import { RowView } from "./surfaces";
import { docLang, screenHtml, sheetScale } from "./docViewRule";
import { closeDocument, readDocument, subscribeDocument, type ShownDoc } from "./docViewStore";

/** CSS: px in an inch — a unit, not a design value */
const CSS_PX_PER_IN = 96;

export function DocViewerHost() {
  const doc = useSyncExternalStore(subscribeDocument, readDocument, readDocument);
  // the last document stays drawn while the view fades out (the overlay is always mounted, only `visible` changes — #1163)
  const last = useRef<ShownDoc | null>(null);
  if (doc) last.current = doc;
  if (Platform.OS !== "web") return null;
  return (
    <FullscreenOverlay visible={!!doc} onClose={closeDocument} testID={doc ? "doc-view" : undefined}>
      {last.current ? <DocViewer key={last.current.html.length + last.current.title} doc={last.current} onClose={closeDocument} /> : null}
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
  const baseW = Math.round((doc.pageWIn ?? P.pageWIn) * CSS_PX_PER_IN);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [actual, setActual] = useState(false);
  const sheetW = size?.w ?? baseW;
  const k = sheetScale(width - 2 * space[3], sheetW, actual);
  const loaded = () => {
    const d = frame.current?.contentDocument;
    if (!d) return;
    d.title = doc.title;
    const el = d.documentElement;
    setSize({ w: Math.max(baseW, el.scrollWidth), h: el.scrollHeight });
  };
  const print = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };
  const fits = k === 1 && !actual;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: c.bg,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      <RowView
        style={{
          minHeight: component.header.bar,
          paddingHorizontal: space[2],
          justifyContent: "space-between",
        }}
      >
        <Button label={t("common.close")} variant="ghost" onPress={onClose} testID="doc-view-close" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="heading" w="semibold" numberOfLines={1} center>
            {doc.title}
          </T>
        </View>
        <Button label={t("doc.view.print")} variant="secondary" onPress={print} disabled={!size} testID="doc-view-print" />
      </RowView>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space[3] }}>
        <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}>
          <Pressable
            testID="doc-view-sheet"
            onPress={fits ? undefined : () => setActual((a) => !a)}
            disabled={fits}
            accessibilityRole="button"
            accessibilityLabel={actual ? t("doc.view.fit") : t("doc.view.actual")}
            style={{
              width: sheetW * k,
              height: (size?.h ?? 0) * k,
              borderWidth: component.hairline,
              borderColor: c.bd,
              backgroundColor: P.paper,
              overflow: "hidden",
            }}
          >
            <View
              style={
                {
                  width: sheetW,
                  height: size?.h ?? 0,
                  transform: [{ scale: k }],
                  transformOrigin: "top left",
                } as object
              }
            >
              {createElement("iframe", {
                ref: frame,
                srcDoc: screenHtml(doc.html),
                title: doc.title,
                onLoad: loaded,
                "data-testid": "doc-view-frame",
                // the sheet answers the press (actual size), not the page inside
                style: {
                  width: sheetW,
                  height: size?.h ?? 0,
                  border: 0,
                  display: "block",
                  pointerEvents: "none",
                  background: P.paper,
                },
              })}
            </View>
          </Pressable>
        </ScrollView>
      </ScrollView>
    </View>
  );
}
