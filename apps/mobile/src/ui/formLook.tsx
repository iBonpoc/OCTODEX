// ПРОТОТИП #5562 — не вливать. Два вида окон с полями: localStorage "octo.proto.form" = "A" | "B"; без него — как есть.
import { Children, createContext, useContext, type ReactNode } from "react";
import { View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";

export type FormLook = "A" | "B" | null;
export const LOOK: FormLook = (() => {
  try {
    const v = typeof localStorage === "undefined" ? null : localStorage.getItem("octo.proto.form");
    return v === "A" || v === "B" ? v : null;
  } catch {
    return null;
  }
})();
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
