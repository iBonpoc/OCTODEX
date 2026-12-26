import { useUnderToast } from "@/ui/toastOver";
import { useNestedRadius } from "@/ui/nestedRadius";
import { useEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from "react";
import { PanResponder, Platform, View, type LayoutChangeEvent } from "react-native";
import Svg from "react-native-svg";
import { SignatureInk } from "./SignatureInkView";
import { strokeController, undoStroke } from "./signaturePen";
import { radius, space, component } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, IconButton, useReadOnly } from "@/ui/controls";
import { useDevice } from "@/theme/ThemeProvider";
import { SignatureFullscreen } from "./SignatureFullscreen";
import { T } from "@/ui/primitives";
import { RowView, useScrollLock } from "@/ui/surfaces";
import { useHideTabBar } from "@/nav/tabBarHide";
import { SIG_BOX, fitSignature, normalizeSignature } from "./signaturePath";
import { padScrollLock } from "./signatureLock";
import { signPress } from "./signatureGate";
import { FieldError } from "@/ui/requiredForm";
import { haptics } from "@/ui/haptics";

/** Finger signature. Output is SVG path data (stored with the visit; PDF in wave 3). */
export function SignaturePad({ onConfirm, disabled, confirmLabel, label, needText, consent = "visit.signConsent", confirmRow }: { onConfirm: (path: string) => void; disabled?: boolean; confirmLabel?: string; /** who signs: «Клиент расписывается здесь» by default */ label?: string; /** the error when the pad is empty: «Нужна подпись клиента» by default */ needText?: string; /** the line under the pad — what the signature confirms: the visit's completed work by default; the estimate — its own; null — none (#1104 п.5) */ consent?: DictKey | null; /** #5372: the confirm shares its row with a second button of the card — draws the confirm given to it */ confirmRow?: (confirm: ComponentProps<typeof Button>) => ReactNode }) {
  const nestInner = useNestedRadius(radius.inner); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const { c } = useTheme();
  const { t } = useI18n();
  // inside <ReadOnly value> (the office's «open as client» preview): the pad is shown as the client will see it, but
  // takes no stroke, no full screen and no confirm — the gestures themselves are not changed
  const ro = useReadOnly();
  const [d, setD] = useState("");
  // #3131: «Подтвердить» без росчерка — ошибка под полем (DS §11 п.3), а не бледная кнопка
  const [need, setNeed] = useState(false);
  useEffect(() => {
    if (d) setNeed(false);
  }, [d]);
  // rule А (docs/specs/28; the director's decision on #274): no bottom bar while a signature is being drawn here —
  // from the first stroke until it is confirmed, cleared or the screen is left; before that the bar stays
  useHideTabBar(!!d);
  const dRef = useRef("");
  // #5478: a toast over the pad lets the finger through to it
  const field = useRef<ComponentRef<typeof View>>(null);
  useUnderToast(field);
  const [h, setH] = useState(0);
  const [w, setW] = useState(0);
  // spec 29: on a phone the field can open on the whole screen, turned along the long side
  const { device } = useDevice();
  const [full, setFull] = useState(false);
  // the stroke owns the finger: the screen does not scroll under it (iOS), the browser does not take it (web)
  const lockScroll = useScrollLock();
  const lockRef = useRef(lockScroll);
  lockRef.current = lockScroll;
  // #3156: on with the stroke, off with its end — and off when the pad leaves the screen mid-stroke (else the screen stays locked)
  // made once (a lazy state init: `useRef(padScrollLock(...))` would build a new one on every render and throw it away)
  const [padLock] = useState(() => padScrollLock(() => lockRef.current));
  useEffect(() => () => padLock.unmount(), [padLock]);
  // S15 (#2215): the spring pen — the finger sets a target, the pen follows it; its points are what is stored and drawn
  const [pen] = useState(() =>
    strokeController(
      () => dRef.current,
      (v) => {
        dRef.current = v;
        setD(v);
      },
    ),
  );
  const at = (e: { nativeEvent: { locationX: number; locationY: number } }) => ({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY });
  const ts = (e: { nativeEvent: { timestamp?: number } }) => e.nativeEvent.timestamp ?? Date.now();
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        padLock.grant();
        pen.down(at(e), ts(e));
      },
      onPanResponderMove: (e) => pen.move(at(e), ts(e)),
      onPanResponderRelease: () => {
        pen.up();
        padLock.release();
      },
      onPanResponderTerminate: () => {
        pen.up();
        padLock.terminate();
      },
    }),
  ).current;
  const clear = () => {
    dRef.current = "";
    setD("");
  };
  // #2215: «Отменить штрих» — the last stroke goes, the rest stays as drawn
  const undo = () => {
    dRef.current = undoStroke(dRef.current);
    setD(dRef.current);
  };
  const press = () => {
    const way = signPress(d, { readOnly: ro, disabled });
    if (way === "confirm") onConfirm(normalizeSignature(d, w, h));
    else if (way === "need") {
      setNeed(true);
      haptics.warning();
    }
  };
  // always on (DS §11 п.3): no stroke — the error under the pad; only the read-only preview and a form that is not ready keep it off
  // #4822 п.Б (design review М2): while it cannot be pressed it is `idle` (DS §7.4: the cell `surf2`, `mut` words) — the one yellow on the screen is a step you can take
  const confirmProps: ComponentProps<typeof Button> = { size: "bar", label: confirmLabel ?? t("visit.confirmSign"), icon: "check", full: device === "phone", onPress: press, disabled: ro || disabled, idle: ro || disabled, testID: "signature-confirm" };
  const confirm = <Button {...confirmProps} />;
  return (
    <View style={{ gap: space[2] }}>
      <View
        ref={field}
        onLayout={(e: LayoutChangeEvent) => {
          setH(e.nativeEvent.layout.height);
          setW(e.nativeEvent.layout.width);
        }}
        style={{
          height: component.mediaH,
          borderRadius: nestInner,
          borderWidth: component.hairline,
          // the error (DS §11 п.2): a solid frame in `status.bad.text` (≥ 3:1), the words under the pad
          borderStyle: need ? "solid" : "dashed",
          borderColor: need ? c.status.bad.text : c.bd,
          backgroundColor: c.in,
          overflow: "hidden",
          // web: the browser does not scroll or zoom the page under a finger on the field
          ...(Platform.OS === "web" ? ({ touchAction: "none" } as object) : null),
        }}
        accessibilityLabel={(label ?? t("visit.signHere"))}
        accessibilityState={ro ? { disabled: true } : undefined}
        testID="signature-pad"
        {...(ro ? null : pan.panHandlers)}
      >
        {!d ? (
          <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", paddingHorizontal: space[4] }} pointerEvents="none">
            <T v="caption" tone="mut" center>
              {(label ?? t("visit.signHere"))}
            </T>
          </View>
        ) : null}
        <Svg width="100%" height="100%" pointerEvents="none">
          <SignatureInk d={d} color={c.ink} />
        </Svg>
      </View>
      <FieldError text={need ? (needText ?? t("sig.need")) : undefined} testID="signature-need" />
      {consent ? (
        <T v="caption" tone="mut">
          {t(consent)}
        </T>
      ) : null}
      <RowView>
        {device === "phone" && !ro ? <IconButton icon="expand" label={t("fix.sign.expand")} onPress={() => setFull(true)} /> : null}
        {/* shown once there is a stroke to take back */}
        {ro || !d ? null : <IconButton icon="undo" label={t("sig.undoStroke")} onPress={undo} testID="signature-undo" />}
        {/* #3131: like «Отменить штрих» — only once there is something to clear; never a pale button */}
        {ro || !d ? null : (
          <View testID="signature-clear">
            <Button label={t("visit.clear")} variant="secondary" onPress={clear} />
          </View>
        )}
        {/* a wide window: the confirm in the same row; a phone: its own full row — «Подтвердить подпись» never runs past the card */}
        {device === "phone" || confirmRow ? null : confirm}
      </RowView>
      {confirmRow ? confirmRow(confirmProps) : device === "phone" ? confirm : null}
      <SignatureFullscreen
        visible={full}
        d={d}
        fieldW={w}
        fieldH={h}
        label={label ?? t("visit.signHere")}
        onCancel={() => setFull(false)}
        onDone={(path) => {
          dRef.current = path;
          setD(path);
          setFull(false);
        }}
      />
    </View>
  );
}

/** A saved signature in the 400 × 160 box (same as the PDF): a phone signature looks as drawn, a wide one is never cut. */
export function SignaturePreview({ svg, label }: { svg: string; label: string }) {
  const nestInner = useNestedRadius(radius.inner); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const { c } = useTheme();
  return (
    <View
      style={{ height: component.mediaH, borderRadius: nestInner, borderWidth: component.hairline, borderColor: c.bd, backgroundColor: c.in, overflow: "hidden" }}
      accessibilityLabel={label}
    >
      {/* the saved path lives in the 400 × 160 box (signaturePath.ts): drawn in that box, left-aligned, never cut */}
      <Svg width="100%" height="100%" viewBox={`0 0 ${SIG_BOX.w} ${SIG_BOX.h}`} preserveAspectRatio="xMinYMid meet" pointerEvents="none">
        {/* #2215 (founder 02.12): the saved signature looks as it was drawn — the same ink as the field and the PDF (the points are
            the stored ones; only the picture is smoothed) */}
        <SignatureInk d={fitSignature(svg)} color={c.ink} />
      </Svg>
    </View>
  );
}
