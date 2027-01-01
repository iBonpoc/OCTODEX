/**
 * A page of another site (#5582): on a phone — the system's browser over the app (a build that has it: ./cloud/socialAuth
 * `hasGoogleWindow`), so coming back is one press; else, and on the web, the device's browser (a new tab).
 */
import { Linking, Platform } from "react-native";
import { hasGoogleWindow } from "@/cloud/socialAuth";

export async function openPage(url: string): Promise<void> {
  if (Platform.OS !== "web") {
    try {
      if (!hasGoogleWindow()) throw new Error("no system window in this build");
      const WebBrowser = require("expo-web-browser") as typeof import("expo-web-browser");
      await WebBrowser.openBrowserAsync(url);
      return;
    } catch {
      // the device's browser below
    }
  }
  await Linking.openURL(url);
}
