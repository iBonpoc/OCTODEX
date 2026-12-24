/**
 * The mark of a required field (DS §11 п.4, #5229; founder 23.12: «обязательные поля… красной звездочкой, и все»): a red «*»
 * after the label; optional fields carry no mark at all. Which field is required is data (`features/requiredFields.ts` →
 * `useRequiredForm` → `FieldBinding.required`, or the field's `required` prop); only the shared fields draw it.
 */
import { useContext } from "react";
import { Platform, Text } from "react-native";
import { useI18nOrNull } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { RequiredCtx } from "./requiredCtx";

/** « *» in the colour of an error, inside the label's own text: the screen reader hears «обязательно», not «звёздочка» */
export function RequiredMark({ on }: { on?: boolean }) {
  const { c } = useTheme();
  if (!on) return null;
  return (
    <Text aria-hidden style={{ color: c.status.bad.text }}>
      {"\u00A0*"}
    </Text>
  );
}

/**
 * The screen reader's word for a required control. The web has `aria-required` on an input; a phone has no such state, and a
 * button (a select) has none anywhere — there the word is in the name.
 */
export function useRequiredName() {
  const i18n = useI18nOrNull();
  return (name: string | undefined, required: boolean, kind: "input" | "button") =>
    required && name && i18n && (kind === "button" || Platform.OS !== "web") ? `${name}, ${i18n.t("form.required")}` : name;
}

export const useRequiredCtx = () => useContext(RequiredCtx);
