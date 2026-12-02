/**
 * DRAFT for the #3594 «как будет» snapshots only (ds/3594-schedule-proposal) — the place of S14 `DaySlotPicker`, the shared component
 * «Встраивание» №1 builds (#3659). Not for `main`: the real one lives in `src/ui`, with its DS card, showcase and tests.
 * One block for «when»: a small length capsule «2 ч ⌄» (a menu), the strip of the working day (the hours, the busy pieces `surf2`
 * «занят», the visit's block framed `ink` — never `acc`, rule 2), the block's start and end over the strip; a tap on the strip
 * moves the start to that step (a drag — the real component).
 */
import { useRef, useState } from "react";
import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Menu, type MenuItem } from "@/ui/overlays";
import { Icon, Press, T } from "@/ui/primitives";

export type SlotBusy = { from: number; to: number; who: string };

export function DaySlotPickerDraft({
  label, busyWord, legend, hours, startMin, duration, busy, durations, durationLabel, timeLabel, onStart, onDuration, testID,
}: {
  label: string;
  /** «занят» inside a grey piece */
  busyWord: string;
  /** «Занято: 9:00 AM – 10:30 AM · Alex Petrov» under the strip */
  legend?: string;
  hours: { dayStartMin: number; dayEndMin: number; stepMin: number };
  startMin: number;
  duration: number;
  busy: SlotBusy[];
  durations: { key: number | "other"; label: string }[];
  durationLabel: string;
  /** a minute of the day → «10:30» / «10 AM» */
  timeLabel: (m: number, form?: "hour" | "bare") => string;
  onStart: (m: number) => void;
  onDuration: (m: number) => void;
  testID: string;
}) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const cap = useRef<React.ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const span = hours.dayEndMin - hours.dayStartMin;
  const x = (m: number) => (w * (Math.min(Math.max(m, hours.dayStartMin), hours.dayEndMin) - hours.dayStartMin)) / span;
  const end = startMin + duration;
  const hoursList: number[] = [];
  for (let m = hours.dayStartMin; m <= hours.dayEndMin; m += 60) hoursList.push(m);
  const strip = size.hitMin;
  const label16 = space[4];
  // the block label «10:30–12:30»: wide enough for two times at `micro`
  const blockLabelW = space[8] * 3;
  const items: MenuItem<string>[] = durations.map((d) => ({ key: String(d.key), label: d.label, selected: d.key === duration }));
  return (
    <View testID={testID} style={{ gap: space[2] }}>
      {/* the head: «Время» on the left, the small length capsule on the right (#3658: «очень маленький селектор») */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T v="caption" tone="mut">{label}</T>
        <Press
          testID={`${testID}-duration`}
          visibleHeight={size.controlMd}
          accessibilityRole="button"
          accessibilityLabel={durationLabel}
          onPress={() => cap.current?.measureInWindow((ax: number, ay: number, aw: number, ah: number) => setAnchor({ x: ax, y: ay, w: aw, h: ah }))}
        >
          <View
            ref={cap}
            style={{ height: size.controlMd, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: component.hairline, borderColor: c.bdField, backgroundColor: c.surf, flexDirection: "row", alignItems: "center", gap: space[1] }}
          >
            <T v="caption" w="semibold">{durationLabel}</T>
            <Icon name="chevronDown" s={size.iconXs} color={c.mut} />
          </View>
        </Press>
      </View>
      {/* the block's start and end, over the strip at the block's edges */}
      <View style={{ height: label16 }}>
        {w ? (
          // «10:30–12:30» centred over the block, kept inside the strip (two labels at the edges of a 2-hour block meet on 390)
          <T
            v="micro"
            w="semibold"
            tabular
            numberOfLines={1}
            style={{ position: "absolute", width: blockLabelW, textAlign: "center", left: Math.min(Math.max((x(startMin) + x(end)) / 2 - blockLabelW / 2, 0), w - blockLabelW) }}
          >
            {`${timeLabel(startMin, "bare")}–${timeLabel(end, "bare")}`}
          </T>
        ) : null}
      </View>
      {/* the strip of the working day: a tap puts the start at that step */}
      <Press
        testID={`${testID}-strip`}
        accessibilityRole="adjustable"
        accessibilityLabel={`${label}: ${timeLabel(startMin)} – ${timeLabel(end)}`}
        onPress={(e) => {
          // native: locationX; the web's press event is the DOM one — offsetX (the pieces take no touches, so it is the strip's own)
          const ne = e.nativeEvent as unknown as { locationX?: number; offsetX?: number };
          const lx = ne.locationX ?? ne.offsetX;
          if (!w || lx === undefined || Number.isNaN(lx)) return;
          const m = hours.dayStartMin + Math.round(((lx / w) * span) / hours.stepMin) * hours.stepMin;
          onStart(Math.min(Math.max(m, hours.dayStartMin), hours.dayEndMin - duration));
        }}
      >
        <View
          onLayout={(e) => setW(e.nativeEvent.layout.width)}
          style={{ height: strip, borderRadius: radius.tip, borderWidth: component.hairline, borderColor: c.bd, backgroundColor: c.surf, overflow: "hidden" }}
        >
          {hoursList.slice(1, -1).map((m) => (
            <View key={m} pointerEvents="none" style={{ position: "absolute", left: x(m), top: 0, bottom: 0, width: component.hairline, backgroundColor: c.bd }} />
          ))}
          {busy.map((b, i) => (
            <View key={i} pointerEvents="none" style={{ position: "absolute", left: x(b.from), width: x(b.to) - x(b.from), top: 0, bottom: 0, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
              {x(b.to) - x(b.from) > space[8] + space[2] ? <T v="micro" tone="mut" numberOfLines={1}>{busyWord}</T> : null}
            </View>
          ))}
          {w ? (
            <View
              pointerEvents="none"
              style={{ position: "absolute", left: x(startMin), width: x(end) - x(startMin), top: 0, bottom: 0, borderRadius: radius.tip, borderWidth: component.selectedBorder, borderColor: c.ink }}
            />
          ) : null}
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
      {/* who the grey pieces belong to — the strip's legend */}
      {legend ? <T v="caption" tone="mut">{legend}</T> : null}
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
