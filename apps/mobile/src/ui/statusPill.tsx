/**
 * StatusPill («Плашка статуса», DS §3.3): a status as an icon and a word — `chip.h` 24, radius 12, the icon `statusPill.icon` 16
 * and the word `caption` 13/600 in the quiet tones `status[x].fill` / `.text` of the theme (ok #86D3A0/#1C2E23 …), padding 7 · 9. Five: ok ✓, info ◷, warn !, bad ×, neutral — with `draft` a dashed ring (черновик), without it a ring with a dash (нет / отменён). It presses only
 * where the office changes the status (the object's header → `StatusMenu`, DS А10: then 32 high (`statusPill.hMenu`) with a field's frame
 * and «⌄»); elsewhere it is text.
 */
import { View } from "react-native";
import { component, radius, space, spaceHalf, statusGlyph, type StatusName } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T } from "./primitives";

export function StatusPill({ status, label, draft, onPress, a11y, testID, menu, expanded }: {
  status: StatusName;
  label: string;
  /** grey «draft» (not finished) — the dashed ring; without it the grey one is «none / cancelled» (DS §3.3) */
  draft?: boolean;
  /** the office in the object's header: opens the status picker */
  onPress?: () => void;
  /** what a screen reader hears on a pressable pill («Статус: Отправлена, изменить») — default the word */
  a11y?: string;
  testID?: string;
  /** the press opens the status menu (DS А10, `StatusMenu`): «⌄» after the word, in the status tone; read as a button with a menu */
  menu?: boolean;
  /** with `menu`: the menu is open now */
  expanded?: boolean;
}) {
  const { c } = useTheme();
  const st = c.status[status];
  // a badge that opens the status menu looks pressable: 32 high, a field's thin frame (DS А10); the plain badge stays as it was
  const opens = !!(menu && onPress);
  const pill = (
    <View
      accessibilityRole={onPress ? undefined : "text"}
      accessibilityLabel={onPress ? undefined : label}
      testID={onPress ? undefined : testID}
      style={{
        minHeight: opens ? component.statusPill.hMenu : component.chip.h,
        borderWidth: opens ? component.hairline : 0,
        borderColor: c.bdField,
        paddingLeft: component.statusPill.padL,
        paddingRight: component.statusPill.padR,
        paddingVertical: spaceHalf.hair,
        borderRadius: radius.pill,
        // #2363 N1 (вариант А): quiet — the icon and the word in the status tone, no muddy fill; only «плохо» (bad: act now —
        // «Просрочен», «Пропущен») keeps its fill. Rule 2 holds: always the icon AND the word
        backgroundColor: status === "bad" ? st.fill : "transparent",
        flexDirection: "row",
        alignItems: "center",
        gap: space[1],
        alignSelf: "flex-start",
        // a long word (RU / ES, a bigger system font) wraps inside the pill, it is never cut
        maxWidth: "100%",
      }}
    >
      <Icon name={statusGlyph(status, draft)} s={component.statusPill.icon} color={st.text} />
      <T v="caption" w="semibold" capped style={{ color: st.text, flexShrink: 1 }}>
        {label}
      </T>
      {opens ? <Icon name="chevronDown" s={component.statusPill.icon} color={st.text} /> : null}
    </View>
  );
  if (!onPress) return pill;
  return (
    <Press
      onPress={onPress}
      visibleHeight={opens ? component.statusPill.hMenu : component.chip.h}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      testID={testID}
      containerStyle={{ alignSelf: "flex-start" }}
      {...(menu ? ({ accessibilityState: { expanded: !!expanded }, "aria-haspopup": "menu", "aria-expanded": !!expanded } as object) : null)}
    >
      {pill}
    </Press>
  );
}
