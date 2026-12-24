/**
 * The figures of DS §12.12 (design/gorix-ds/GORIX-DS.md §12.12 «Визуальный язык числами»):
 * - NumberTrio — «тройка цифр» (four of them stand two by two on the phone, #5093): three cells `surf2` (radius 14) 8 apart, the figure 17/700 over its word 12/600 `mut`.
 * - FigureRow — a row «цифры справа»: a card from `figureRow.h` 64, an icon in a square 40 (radius 13) on the cell, the name 15/700 and
 *   a line 12/600 `mut`; on the right columns «word 12 / value 15/700» (`colW` 64 at least each but the last; a wider value widens the column, the text beside it is cut), or a StatusPill, or «›».
 * - TimerLine — «таймер»: the iOS-like dial `timer` 24 (founder 02.12.2026, #2528), «1:12:40» 17/700 tabular, «с 8:34» 13 `mut`; on the right a round 32 («⌃»).
 * - TimeSlot — «время и интервал»: the hour column `timeSlot.timeW` 44 (the hour 15/700, the length 12) and the visit's card with the
 *   interval plate 26 «8:30 ▸ 12:30» of two halves; the nearest one in the accent's TONE (`tint`/`tint2` + `accText`), never a fill.
 * All figures are tabular (T draws them so).
 */
import { useNestedRadius } from "./nestedRadius";
import { type ReactNode } from "react";
import { View } from "react-native";
import Svg, { Line } from "react-native-svg";
import { component, pastels, radius, rhythm, size, space, spaceHalf, type StatusName } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { IconButton } from "./controls";
import { Icon, Press, T, type IconKey } from "./primitives";
import { StatusPill } from "./statusPill";
import { pastelOf } from "./pastelOf";
import { meridiemParts } from "./timeStackRule";
import type { IconAction } from "./templates/types";

/** «4 ч на месте · 12 мин в дороге · Alex мастер» */
export function NumberTrio({ items, testID, look = "cells" }: {
  /** four (#5093: «Смета · Оплачено · Кредит выдан · Остаток») — two by two on the phone, where one row would cut a sum; one row from 820 */
  items: Figures;
  testID?: string;
  /** DS §12.12 макет 3 «Клиент» (`.num3`): `plain` — no cells, the word 12/600 `mut` over the figure 22, left-aligned */
  look?: "cells" | "plain";
}) {
  const { wide } = useDevice();
  const row = (from: number, to: number) => (
    <View style={{ flexDirection: "row", gap: rhythm.cardGap }}>
      {items.slice(from, to).map((f, i) => (look === "plain" ? <PlainFig key={i} f={f} /> : <TrioCell key={i} f={f} />))}
    </View>
  );
  return (
    <View testID={testID} style={{ gap: rhythm.cardGap }}>
      {items.length === 4 && !wide ? <>{row(0, 2)}{row(2, 4)}</> : row(0, items.length)}
    </View>
  );
}
type Fig = { value: string; label: string };
export type Figures = readonly [Fig, Fig, Fig] | readonly [Fig, Fig, Fig, Fig];
function PlainFig({ f }: { f: Fig }) {
  return (
    <View accessible accessibilityLabel={`${f.label} ${f.value}`} style={{ flex: 1, minWidth: 0 }}>
      <T v="micro" w="semibold" tone="mut" numberOfLines={1}>
        {f.label}
      </T>
      {/* #2995 (layout review 27.11): «$3,420.…» was cut at 390 by the 22 figure in a 103 cell — the job's cells' size, sums whole */}
      <T v="heading" w="bold" numberOfLines={1}>
        {f.value}
      </T>
    </View>
  );
}

/** «Работа · 3 из 5 · 62 %» — progress in words (DS: no bar): the caption 12/600 `mut` on the left, the figure 15/700 on the right */
export function ProgressWords({ caption, value, testID }: { caption: string; value?: string; testID?: string }) {
  return (
    <View testID={testID} accessible accessibilityLabel={[caption, value].filter(Boolean).join(", ")} style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space[2] + spaceHalf.hair }}>
      <T v="micro" w="semibold" tone="mut" numberOfLines={1} style={{ flexShrink: 1 }}>
        {caption}
      </T>
      {value ? (
        <T v="body" w="bold" numberOfLines={1}>
          {value}
        </T>
      ) : null}
    </View>
  );
}
function TrioCell({ f }: { f: Fig }) {
  const nestInner = useNestedRadius(radius.inner); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={`${f.value} ${f.label}`} style={{ flex: 1, minWidth: 0, backgroundColor: c.surf2, borderRadius: nestInner, paddingVertical: space[2], paddingHorizontal: space[2], alignItems: "center" }}>
      <T v="heading" numberOfLines={1}>
        {f.value}
      </T>
      <T v="micro" tone="mut" numberOfLines={1}>
        {f.label}
      </T>
    </View>
  );
}

/** a value column on the right of a FigureRow; `tone` — a status word («Просрочен 9 дн» bad) */
export type FigureCol = { label: string; value: string; tone?: StatusName };

export function FigureRow({ title, line, icon, lead, cols, value, status, onPress, testID, tone, iconTone, avatar }: {
  title: string;
  line?: string;
  /** the icon in the square 40 */
  icon?: IconKey;
  /** instead of the icon: a short word in the square («7:30») */
  lead?: string;
  /** the columns «word / value» on the right */
  cols?: FigureCol[];
  /** #5105 (the visit's «Материалы»): a sum alone on the right, before the «›» — no word over it */
  value?: string;
  status?: { status: StatusName; label: string };
  /** the row opens something: «›» on the right when there are no columns */
  onPress?: () => void;
  testID?: string;
  /** DS §12.12 макет 3 «Gate code 4512 · small dog»: the warm plate — the row on `status.warn.fill`, its words `status.warn.text` */
  tone?: "warn";
  /** DS §12.12 макет 6 «Оплачены сегодня»: the icon in a status colour («✓» ok) — the row's words keep theirs */
  iconTone?: StatusName;
  /** DS §12.12 макет 5 «Смета, редактор» (the client card): the person's initials on their pastel, a circle `avatar.md` 36, not the square */
  avatar?: { initials: string; name: string };
}) {
  const { c, name: themeName } = useTheme();
  const k = component.figureRow;
  const warm = tone === "warn" ? c.status.warn : null;
  const said = [title, line, ...(cols ?? []).map((x) => `${x.label} ${x.value}`), value, status?.label].filter(Boolean).join(", ");
  const body = (
    <View
      style={{
        minHeight: k.h,
        backgroundColor: warm ? warm.fill : c.surf,
        borderRadius: radius.card,
        borderTopWidth: component.hairline,
        borderTopColor: c.hl,
        paddingVertical: space[2] + spaceHalf.hair,
        paddingHorizontal: space[3],
        flexDirection: "row",
        alignItems: "center",
        gap: space[3],
      }}
    >
      {avatar ? (
        <View style={{ width: component.avatar.md, height: component.avatar.md, borderRadius: radius.round.avatar, backgroundColor: pastels[themeName][pastelOf(avatar.name)].fill, alignItems: "center", justifyContent: "center" }}>
          <T v="caption" w="bold" style={{ color: pastels[themeName][pastelOf(avatar.name)].text }} numberOfLines={1}>
            {avatar.initials}
          </T>
        </View>
      ) : null}
      {!avatar && (icon || lead) ? (
        <View style={{ width: k.icon, height: k.icon, borderRadius: k.iconRadius, backgroundColor: warm ? c.track : c.surf2, alignItems: "center", justifyContent: "center" }}>
          {icon ? <Icon name={icon} s={size.iconMd} color={warm ? warm.text : iconTone ? c.status[iconTone].text : c.ink} /> : (
            <T v="caption" w="bold" numberOfLines={1}>
              {lead}
            </T>
          )}
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="body" w="bold" numberOfLines={1} style={warm ? { color: warm.text } : undefined}>
          {title}
        </T>
        {line ? (
          <T v="micro" w="semibold" tone={warm ? "warn" : "mut"} numberOfLines={1}>
            {line}
          </T>
        ) : null}
      </View>
      {(cols ?? []).map((x, i, all) => (
        <View key={x.label} style={{ alignItems: "flex-end", flexShrink: 0, minWidth: i < all.length - 1 ? k.colW : undefined }}>
          <T v="micro" tone="mut" numberOfLines={1}>
            {x.label}
          </T>
          <T v="body" w="bold" tone={x.tone ?? "ink"} numberOfLines={1}>
            {x.value}
          </T>
        </View>
      ))}
      {value ? (
        <T v="body" w="bold" tabular numberOfLines={1} style={{ flexShrink: 0 }}>
          {value}
        </T>
      ) : null}
      {status ? <StatusPill status={status.status} label={status.label} /> : null}
      {onPress && !cols?.length && !status && !warm ? <Icon name="chevronRight" s={size.iconMd} color={c.mut} /> : null}
    </View>
  );
  if (!onPress)
    return (
      <View testID={testID} accessible accessibilityLabel={said}>
        {body}
      </View>
    );
  return (
    <Press testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={said}>
      {body}
    </Press>
  );
}

/** «⏲ 1:12:40 с 8:34 ⌃» — the time on the visit (the dial `timer`, «как в iOS», founder 02.12.2026, #2528); `action` — the round 32 on the right */
export function TimerLine({ value, since, action, testID }: { value: string; since?: string; action?: IconAction; testID?: string }) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
      <View accessible accessibilityLabel={[value, since].filter(Boolean).join(", ")} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[2] }}>
        <Icon name="timer" s={size.iconMd} color={c.ink} />
        <T v="heading" numberOfLines={1}>
          {value}
        </T>
        {since ? (
          <T v="caption" tone="mut" numberOfLines={1}>
            {since}
          </T>
        ) : null}
      </View>
      {action ? <IconButton icon={action.icon} label={action.a11y} onPress={action.onPress} testID={action.testID} size="card" /> : null}
    </View>
  );
}

/**
 * TimeStack — the time of a visit in the CALENDAR (DS §12 «Время и интервал»): «8:30 AM» → the digits and «AM» as two small letters
 * in a COLUMN beside them — «A» over «M» (founder 21.11, #2363 q73: «цифры горизонтально, буквы вертикально»), the column no higher
 * than a digit («вместе высотой как цифра»), its top and bottom on the digits' (#3234). Only the calendar: План «День» and «Неделя»
 * (founder 02.12, #3653: «В календаре, да, должны быть, в столбик, AM, PM»; #3655) — elsewhere (Главная, «Мой день») the time is text.
 * `size` — `sm` the plate's 13/700 (`timeSlot.meridiem*`), `lg` the calendar row's hour 17 (`timeSlot.meridiem*Lg`). A screen reader
 * hears «8:30 AM» whole: inside a row or a slot from the row's own label (the letters are hidden), standing alone (`said`) from its own;
 * no AM / PM («14:00», «Весь день») — the text as it is.
 */
export function TimeStack({ text, size: sz = "sm", color, said, testID }: {
  text: string;
  size?: "sm" | "lg";
  /** the digits' and letters' colour; none — `ink` */
  color?: string;
  /** standing alone (not inside a row / slot that says it): its own element for a screen reader, «8:30 AM» */
  said?: boolean;
  testID?: string;
}) {
  const { c } = useTheme();
  const k = component.timeSlot;
  const p = meridiemParts(text);
  const fg = color ?? c.ink;
  const lg = sz === "lg";
  const letter = lg ? { fontSize: k.meridiemLg, lineHeight: k.meridiemLineLg } : { fontSize: k.meridiem, lineHeight: k.meridiemLine };
  return (
    <View testID={testID} accessible={said || undefined} accessibilityRole={said ? "text" : undefined} accessibilityLabel={said ? p.said : undefined} style={{ flexDirection: "row", alignItems: "center", gap: spaceHalf.hair }}>
      <T v={lg ? "heading" : "caption"} w={lg ? undefined : "bold"} tabular={lg} style={{ color: fg, flexShrink: 0 }} numberOfLines={1}>
        {p.digits}
      </T>
      {p.letters ? (
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ alignItems: "center", marginTop: lg ? k.meridiemShiftLg : k.meridiemShift }}>
          {p.letters.map((ch, i) => (
            <T key={i} v="micro" w="bold" capped style={{ color: fg, ...letter }}>
              {ch}
            </T>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** «8:30 ᴬᴹ ▸ 12:30 ᴾᴹ» — the interval as a plate of two halves (the start's half points to the end); no `to` — one half («Весь день») */
export function IntervalPlate({ from, to, near }: { from: string; to: string; near?: boolean }) {
  const { c } = useTheme();
  const k = component.timeSlot;
  const fg = near ? c.accText : c.ink;
  return (
    <View style={{ flexDirection: "row", height: k.interval, borderRadius: radius.badge, overflow: "hidden", backgroundColor: near ? c.tint : c.surf2, alignSelf: "flex-start" }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: space[2] + spaceHalf.hair, paddingRight: to ? 0 : space[2] + spaceHalf.hair, backgroundColor: near ? c.tint2 : c.surf3 }}>
        <TimeStack text={from} color={fg} />
        {to ? (
          <View style={{ width: k.notch, alignItems: "center" }}>
            <Icon name="chevronRight" s={size.iconXs} color={fg} />
          </View>
        ) : null}
      </View>
      {to ? (
        <View style={{ justifyContent: "center", paddingHorizontal: space[2] + spaceHalf.hair }}>
          <TimeStack text={to} color={fg} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * One visit on the Plan's day: the hour column on the left and the visit's card — the interval plate with a StatusPill (or `right`)
 * on its line, the name 15/600 and the line 13 `mut`. `near` — the nearest visit: its plate in the accent's tone.
 */
export function TimeSlot({ hour, length, from, to, near, title, line, status, right, top, oneLine, onPress, testID }: {
  hour: string;
  length?: string;
  from: string;
  to: string;
  near?: boolean;
  title: string;
  line?: string;
  status?: { status: StatusName; label: string };
  /** instead of the status: what stands on the right of the plate (the tech's initials) */
  right?: ReactNode;
  /** v2 макет 2: what stands over the plate inside the card — the hatched «в дороге · 12 мин» (`HatchPlate`) */
  top?: ReactNode;
  /** v2 макет 2: «работа · мастер» in one line, cut at the end */
  oneLine?: boolean;
  onPress?: () => void;
  testID?: string;
}) {
  const { c } = useTheme();
  const k = component.timeSlot;
  const said = [to ? `${from}–${to}` : from, title, line, status?.label].filter(Boolean).join(", ");
  const card = (
    <View style={{ backgroundColor: c.surf, borderRadius: radius.card, borderTopWidth: component.hairline, borderTopColor: c.hl, paddingVertical: space[2] + spaceHalf.hair, paddingHorizontal: space[3], gap: spaceHalf.tight }}>
      {top ? <View style={{ marginBottom: spaceHalf.hair }}>{top}</View> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
        <IntervalPlate from={from} to={to} near={near} />
        <View style={{ flex: 1 }} />
        {status ? <StatusPill status={status.status} label={status.label} /> : right}
      </View>
      <View>
        <T v="body" w="semibold" numberOfLines={1}>
          {title}
        </T>
        {line ? (
          // two lines: «Bathroom remodel: vanity, toilet, tile · Alex» is not cut to «Bathroom remodel: va…» (audit 12 §2.1)
          <T v="caption" tone="mut" numberOfLines={oneLine ? 1 : 2}>
            {line}
          </T>
        ) : null}
      </View>
    </View>
  );
  return (
    <View testID={testID} style={{ flexDirection: "row", gap: space[2] + spaceHalf.hair }}>
      <View style={{ width: k.timeW }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <T v="body" w="bold" numberOfLines={1}>
          {hour}
        </T>
        {length ? (
          <T v="micro" tone="mut" numberOfLines={1}>
            {length}
          </T>
        ) : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {onPress ? (
          <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={said}>
            {card}
          </Press>
        ) : (
          <View accessible accessibilityLabel={said}>
            {card}
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * «в дороге · 12 мин» (DS макет 2 `.hatch`): a plate 30 high, radius 12, diagonal stripes 7 every 13 (135°) and a hairline edge, the
 * word 12/600 `mut` in the middle — the time on the road, not a progress.
 */
export function HatchPlate({ label, testID }: { label: string; testID?: string }) {
  const nestField = useNestedRadius(radius.field); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const { c } = useTheme();
  const step = HATCH.period * Math.SQRT2;
  return (
    <View testID={testID} accessibilityRole="text" accessibilityLabel={label} style={{ height: HATCH.h, borderRadius: nestField, overflow: "hidden", borderWidth: component.hairline, borderColor: c.bd, alignItems: "center", justifyContent: "center" }}>
      <Svg style={{ position: "absolute", left: 0, top: 0 }} width="100%" height={HATCH.h}>
        {Array.from({ length: HATCH.count }, (_, i) => (
          <Line key={i} x1={i * step} y1={HATCH.h + HATCH.band} x2={i * step + HATCH.h + 2 * HATCH.band} y2={-HATCH.band} stroke={c.surf2} strokeWidth={HATCH.band} />
        ))}
      </Svg>
      <T v="micro" tone="mut" numberOfLines={1}>
        {label}
      </T>
    </View>
  );
}
/** the hatch: 30 high, stripes 7 wide every 13 (along the 135° normal), enough of them for a 1280 card */
const HATCH = { h: space[6] + spaceHalf.tight, band: 7, period: 13, count: 80 } as const;

/** «Позиции  7» — the count in a cell beside a block's title (DS §12.12 №5, «Your Habit (18)» of образец №2): `chip.h` 24, 13/700 */
export function CountPill({ n, testID }: { n: number; testID?: string }) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ minWidth: component.chip.h + space[1], height: component.chip.h, paddingHorizontal: space[2], borderRadius: radius.badge, backgroundColor: c.surf, borderTopWidth: component.hairline, borderTopColor: c.hl, alignItems: "center", justifyContent: "center" }}>
      <T v="caption" w="bold" tabular numberOfLines={1}>
        {n}
      </T>
    </View>
  );
}

/**
 * «⚿ Код 4512 · собака» (DS §12.12 макет 4): a StatusPill with its own icon — the visit's access words in the warm tone, beside the
 * status pill. One line, cut with «…»; it presses when there is more to read (the sheet with the whole note).
 */
export function TonePill({ tone, icon, label, onPress, testID }: { tone: StatusName; icon: IconKey; label: string; onPress?: () => void; testID?: string }) {
  const { c } = useTheme();
  const st = c.status[tone];
  const pill = (
    <View
      style={{
        minHeight: component.chip.h,
        paddingLeft: component.statusPill.padL,
        paddingRight: component.statusPill.padR,
        borderRadius: radius.badge,
        backgroundColor: st.fill,
        flexDirection: "row",
        alignItems: "center",
        gap: space[1],
        flexShrink: 1,
      }}
    >
      <Icon name={icon} s={component.statusPill.icon} color={st.text} />
      <T v="micro" w="semibold" capped numberOfLines={1} style={{ color: st.text, flexShrink: 1 }}>
        {label}
      </T>
    </View>
  );
  if (!onPress)
    return (
      <View testID={testID} accessible accessibilityLabel={label} style={{ flexShrink: 1, minWidth: 0 }}>
        {pill}
      </View>
    );
  return (
    <Press testID={testID} onPress={onPress} visibleHeight={component.chip.h} accessibilityRole="button" accessibilityLabel={label} containerStyle={{ flexShrink: 1, minWidth: 0 }}>
      {pill}
    </Press>
  );
}
