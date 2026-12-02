/**
 * DRAFT for the #3594 «как будет» snapshots only (ds/3594-schedule-proposal) — the place of S14 `DaySlotPicker`, the shared component
 * «Встраивание» №1 builds (#3659). Not for `main`: the real one lives in `src/ui`, with its DS card, showcase and tests.
 * Round 3б (design + crm reviews): the head row «Время  10:30 AM – 12:30 PM ›  [2 ч ⌄]» — the value opens the day's list of starts,
 * the capsule (visible 40, small by width) — the length menu; under it the strip of the working day: busy pieces `surf2` with a `bd`
 * frame and hatching (seen without colour), «занят» when it fits; the visit's block — an `ink` frame with grips at its edges (never
 * `acc`, rule 2); the hours under the strip. A tap on a free place — to the whole hour; a tap inside the block does not move it; a tap
 * on a busy piece names who is busy. A day off — the whole strip grey, «Выходной».
 */
import { useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Menu, type MenuItem } from "@/ui/overlays";
import { Icon, Press, T } from "@/ui/primitives";

export type SlotBusy = { from: number; to: number; who: string };

export function DaySlotPickerDraft({
  label, busyWord, offWord, off, hours, startMin, duration, busy, durations, durationLabel, timeLabel, busyTip, legend, hint, onStart, onDuration, onTimePress, testID,
}: {
  label: string;
  /** «занят» inside a grey piece */
  busyWord: string;
  /** «Выходной» over the whole strip of a day off */
  offWord: string;
  off?: boolean;
  hours: { dayStartMin: number; dayEndMin: number; stepMin: number };
  startMin: number;
  duration: number;
  busy: SlotBusy[];
  durations: { key: number | "other"; label: string }[];
  durationLabel: string;
  /** a minute of the day → «10:30 AM» / «10» («hour») */
  timeLabel: (m: number, form?: "hour") => string;
  /** «Alex Petrov занят 9:00 AM – 10:30 AM» — the tip of a busy piece and its spoken name */
  busyTip: (b: SlotBusy) => string;
  /** «Занято: … · имя» — only when several people are chosen */
  legend?: ReactNode;
  /** «Нажмите или тяните» — until the first touch */
  hint?: string;
  onStart: (m: number) => void;
  onDuration: (m: number) => void;
  /** the value «10:30 AM – 12:30 PM ›» opens the day's list of starts (its last row — «Другое время…») */
  onTimePress: () => void;
  testID: string;
}) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const [tip, setTip] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const cap = useRef<React.ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const span = hours.dayEndMin - hours.dayStartMin;
  const x = (m: number) => (w * (Math.min(Math.max(m, hours.dayStartMin), hours.dayEndMin) - hours.dayStartMin)) / span;
  const end = startMin + duration;
  const hoursList: number[] = [];
  for (let m = hours.dayStartMin; m <= hours.dayEndMin; m += 60) hoursList.push(m);
  const strip = size.hitMin;
  const label16 = space[4];
  const items: MenuItem<string>[] = durations.map((d) => ({ key: String(d.key), label: d.label, selected: d.key === duration }));
  const tipB = tip !== null ? busy[tip] : undefined;
  // a tap — to the whole hour (a target of ~36 pt on 390); the half hours — by a drag or `adjustable` (the real S14)
  const minuteAt = (lx: number) => hours.dayStartMin + Math.floor(((lx / w) * span) / 60) * 60;
  const exact = (lx: number) => hours.dayStartMin + (lx / w) * span;
  // the hatching of a busy piece: thin `bd` lines every `space[2]` — the piece reads without its colour
  const hatch = (from: number, to: number) => {
    const out: number[] = [];
    for (let px = space[1]; px < x(to) - x(from); px += space[2]) out.push(px);
    return out;
  };
  return (
    <View testID={testID} style={{ gap: space[2] }}>
      {/* the head row: «Время», the value with «›» (the day's list), the length capsule on the right */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
        <T v="caption" tone="mut">{label}</T>
        <View style={{ flex: 1, minWidth: 0 }}>
          {off ? null : (
            <Press testID={`${testID}-time`} visibleHeight={component.button.phone} accessibilityRole="button" accessibilityLabel={`${label}: ${timeLabel(startMin)} – ${timeLabel(end)}`} onPress={onTimePress}>
              <View style={{ height: component.button.phone, flexDirection: "row", alignItems: "center", gap: space[1] }}>
                <T v="body" w="semibold" tabular numberOfLines={1}>{`${timeLabel(startMin)} – ${timeLabel(end)}`}</T>
                <Icon name="chevronRight" s={size.iconXs} color={c.mut} />
              </View>
            </Press>
          )}
        </View>
        {off ? null : (
          <Press
            testID={`${testID}-duration`}
            visibleHeight={component.button.phone}
            accessibilityRole="button"
            accessibilityLabel={durationLabel}
            onPress={() => cap.current?.measureInWindow((ax: number, ay: number, aw: number, ah: number) => setAnchor({ x: ax, y: ay, w: aw, h: ah }))}
          >
            <View
              ref={cap}
              style={{ height: component.button.phone, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: component.hairline, borderColor: c.bdField, backgroundColor: c.surf, flexDirection: "row", alignItems: "center", gap: space[1] }}
            >
              <T v="body" w="semibold">{durationLabel}</T>
              <Icon name="chevronDown" s={size.iconXs} color={c.mut} />
            </View>
          </Press>
        )}
      </View>
      {/* the strip of the working day */}
      <Press
        testID={`${testID}-strip`}
        accessibilityRole="adjustable"
        accessibilityLabel={off ? `${label}: ${offWord}` : [`${label}: ${timeLabel(startMin)} – ${timeLabel(end)}`, ...busy.map(busyTip)].join(". ")}
        disabled={off}
        onPress={(e) => {
          // native: locationX; the web's press event is the DOM one — offsetX (the pieces take no touches, so it is the strip's own)
          const ne = e.nativeEvent as unknown as { locationX?: number; offsetX?: number };
          const lx = ne.locationX ?? ne.offsetX;
          if (!w || lx === undefined || Number.isNaN(lx)) return;
          setTouched(true);
          const at = exact(lx);
          // a tap inside the visit's block does not move it
          if (at >= startMin && at < end) return;
          const hit = busy.findIndex((b) => at >= b.from && at < b.to);
          if (hit >= 0) { setTip(hit === tip ? null : hit); return; }
          setTip(null);
          onStart(Math.min(Math.max(minuteAt(lx), hours.dayStartMin), hours.dayEndMin - duration));
        }}
      >
        <View
          onLayout={(e) => setW(e.nativeEvent.layout.width)}
          style={{ height: strip, borderRadius: radius.tip, borderWidth: component.hairline, borderColor: c.bd, backgroundColor: off ? c.surf2 : c.surf, overflow: "hidden", alignItems: "center", justifyContent: "center" }}
        >
          {off ? (
            <T v="caption" tone="mut">{offWord}</T>
          ) : (
            <>
              {hoursList.slice(1, -1).map((m) => (
                <View key={m} pointerEvents="none" style={{ position: "absolute", left: x(m), top: 0, bottom: 0, width: component.hairline, backgroundColor: c.bd }} />
              ))}
              {busy.map((b, i) => (
                <View
                  key={i}
                  pointerEvents="none"
                  style={{ position: "absolute", left: x(b.from), width: x(b.to) - x(b.from), top: 0, bottom: 0, backgroundColor: c.surf2, borderWidth: component.hairline, borderColor: c.bdField, overflow: "hidden", alignItems: "center", justifyContent: "center" }}
                >
                  {hatch(b.from, b.to).map((px) => (
                    <View key={px} style={{ position: "absolute", left: px, top: 0, bottom: 0, width: component.hairline, backgroundColor: c.bdField, transform: [{ skewX: "-30deg" }] }} />
                  ))}
                  {x(b.to) - x(b.from) > space[8] + space[2] ? (
                    <View style={{ backgroundColor: c.surf2, paddingHorizontal: space[1] }}>
                      <T v="micro" tone="mut" numberOfLines={1}>{busyWord}</T>
                    </View>
                  ) : null}
                </View>
              ))}
              {w ? (
                <View
                  pointerEvents="none"
                  style={{ position: "absolute", left: x(startMin), width: x(end) - x(startMin), top: 0, bottom: 0, borderRadius: radius.tip, borderWidth: component.selectedBorder, borderColor: c.ink, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spaceGrip }}
                >
                  {/* the grips: the block's edges can be pulled (the real S14) */}
                  <View style={{ width: component.statusEdge, height: space[4], borderRadius: radius.pill, backgroundColor: c.ink }} />
                  <View style={{ width: component.statusEdge, height: space[4], borderRadius: radius.pill, backgroundColor: c.ink }} />
                </View>
              ) : null}
            </>
          )}
        </View>
      </Press>
      {/* the hours under the strip, every two hours (they do not meet on 390) */}
      <View style={{ height: label16 }}>
        {w
          ? hoursList.filter((_, i) => i % 2 === 0).map((m, i, all) => (
              <T
                key={m}
                v="micro"
                tone="mut"
                tabular
                style={i === 0 ? { position: "absolute", left: 0 } : i === all.length - 1 ? { position: "absolute", right: 0 } : { position: "absolute", left: x(m) - space[6], width: space[8] + space[4], textAlign: "center" }}
              >
                {timeLabel(m, "hour")}
              </T>
            ))
          : null}
      </View>
      {tipB ? (
        <View testID={`${testID}-tip`} accessibilityLiveRegion="polite">
          <T v="caption">{busyTip(tipB)}</T>
        </View>
      ) : null}
      {legend}
      {hint && !touched && !off ? <T v="caption" tone="mut">{hint}</T> : null}
      <Menu
        visible={!!anchor}
        anchor={anchor}
        items={items}
        onSelect={(k) => { if (k !== "other") onDuration(Number(k)); }}
        onClose={() => setAnchor(null)}
        a11yLabel={durationLabel}
        fit
      />
    </View>
  );
}

/** the grips stand just inside the frame */
const spaceGrip = space[1];
