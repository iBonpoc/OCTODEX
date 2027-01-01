/**
 * Copy and say whether it happened (#5582: «Скопировано» only after success). The web does it by itself: expo-clipboard's
 * fallback for an old browser answers «done» even when `execCommand` said no.
 */
import * as Clipboard from "expo-clipboard";
import { Platform } from "react-native";

export async function copyChecked(text: string): Promise<boolean> {
  try {
    if (Platform.OS !== "web") return await Clipboard.setStringAsync(text);
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const field = document.createElement("textarea");
      field.value = text;
      document.body.appendChild(field);
      field.select();
      try {
        return document.execCommand("copy");
      } finally {
        field.remove();
      }
    }
  } catch {
    return false;
  }
}
