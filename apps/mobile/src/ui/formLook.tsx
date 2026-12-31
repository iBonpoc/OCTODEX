// ПРОТОТИП #5562 — не вливать. Два вида окон с полями: localStorage "octo.proto.form" = "A" | "B"; без него — как есть.
import { Children, createContext, useContext, type ReactNode } from "react";
import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T } from "./primitives";

export type FormLook = "A" | "B" | null;
export const LOOK: FormLook = (() => {
  try {
    const v = typeof localStorage === "undefined" ? null : localStorage.getItem("octo.proto.form");
    return v === "A" || v === "B" ? v : null;
  } catch {
    return null;
  }
})();
/** «frame» — без квадратиков: выбранная строка подсвечена, рамка acc, «✓» справа; иначе квадрат / радио */
export const FRAME_MARK: boolean = typeof localStorage !== "undefined" && localStorage.getItem("octo.proto.mark") === "frame";
/** prototype values: in the product they become tokens */
export const PROTO = { fieldH: 56, rowH: 52, mainH: 52, labelSize: 13 } as const;

export const InGroupCtx = createContext(false);
export const useInGroup = () => useContext(InGroupCtx);

/** A: the fields of a form as rows of one card; B and «as is»: the fields as they are */
export function RowCard({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  if (LOOK !== "A") return <>{children}</>;
  const items = Children.toArray(children).filter(Boolean);
  return (
    <InGroupCtx.Provider value>
      <View style={{ borderRadius: radius.field, backgroundColor: c.in, overflow: "hidden" }}>
        {items.map((ch, i) => (
          <View key={i}>
            {i > 0 ? <View style={{ height: component.hairline, backgroundColor: c.bd, marginLeft: space[3] + space[5] + space[3] }} /> : null}
            {ch}
          </View>
        ))}
      </View>
    </InGroupCtx.Provider>
  );
}

/** «＋ Добавить …»: значок на одной линии со значками карточки */
export function AddRow({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <Press testID={testID} onPress={onPress} visibleHeight={size.hitMin} accessibilityRole="button" accessibilityLabel={label} style={{ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size.hitMin, paddingHorizontal: LOOK === "A" ? space[3] : 0 }}>
      <Icon name="plus" s={size.iconMd} color={c.accText} />
      <T v="body" w="semibold" style={{ color: c.accText }}>{label}</T>
    </Press>
  );
}

/** один низ для окна и экрана-формы: сплошная полоса, главная кнопка во всю ширину */
export function FormBottom({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return <View style={{ backgroundColor: c.bg, borderTopWidth: component.hairline, borderTopColor: c.bd, padding: space[4], gap: space[2] }}>{children}</View>;
}
