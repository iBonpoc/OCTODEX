import { type ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { LogBox, View } from "react-native";

// PROTOTYPE #2348 (simulator review): the dev warnings bar covers the tab bar — off in this branch
if (__DEV__) LogBox.ignoreAllLogs();
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
// founder 18.12 (#4694): «Перейти на Inter» — the app's one font (Manrope and the unused Onest are gone)
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { I18nProvider } from "@/i18n";
import { StoreProvider } from "@/data/store";
import { StorageReadError } from "@/features/StorageReadError";
import { CrashScreen } from "@/features/CrashScreen";
import { AuthProvider } from "@/cloud/auth";
import { ToastProvider } from "@/ui/overlays";
import { HintsProvider } from "@/ui/hints";
import { PushBridge } from "@/features/PushBridge";
import { NoticeWatcher } from "@/features/notices";
import { RootStack } from "@/nav/RootStack";
import { RouteGuard } from "@/nav/RouteGuard";
import { NavMenuProvider } from "@/nav/NavMenu";
import { SideNav } from "@/nav/SideNav";
import { TabBar } from "@/nav/TabBar";
import { UpdateDriver } from "@/features/UpdateBar";
import { ClosedCompanyNotice } from "@/nav/ClosedCompanyNotice";
import { SlashToSearch } from "@/nav/SearchEntry";
import { CompanyGate } from "@/nav/CompanyGate";
import { LegalGate } from "@/nav/LegalGate";
import { NameAsk } from "@/nav/NameAsk";
import { RemovedCompanyNotice } from "@/nav/RemovedCompanyNotice";
import { CompanySheetHost, CompanySwitchNotice } from "@/features/CompanySwitcher";
import { CameraAccessHost } from "@/features/cameraAccess";
import { DocViewerHost } from "@/ui/docViewer";
import { BootRoot, useBootDone } from "@/features/boot";
import { ErrorReporter } from "@/features/ErrorReporter";
import { MyLanguageSync } from "@/features/myLanguageSync";
import { RecountDrafts } from "@/features/RecountDrafts";
import { PageCopies } from "@/features/PageCopies";

function Shell() {
  const { c, name } = useTheme();
  // the app is on screen: the boot layer under it goes (DS §18.2 «Запуск», #1046)
  useBootDone();
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <StatusBar style={name === "dark" ? "light" : "dark"} />
      <ToastProvider>
        <NavMenuProvider>
          <NoticeWatcher />
          {/* #4901: my app's language → my row of the team (the crew's papers) — nothing on screen */}
          <MyLanguageSync />
          {/* #5461: drafts an older rule or other settings counted are counted again — a toast when the total changed */}
          <RecountDrafts />
          <PageCopies />
          {/* #1555: the app's own error reports (spec 78) — nothing on screen */}
          <ErrorReporter />
          <SlashToSearch />
          {/* 820/1280: the side menu next to every screen (docs/specs/13 §2.5); the phone: nothing here */}
          <View style={{ flex: 1, flexDirection: "row" }}>
            <SideNav />
            <View style={{ flex: 1 }}>
              <RootStack />
              {/* the phone's bottom bar over every screen but forms (docs/specs/28); 820/1280: SideNav instead */}
              <TabBar />
              <RouteGuard />
              <LegalGate />
              {/* 7а-3 «в»: once per company its owner closed (docs/specs/22 §3.6) */}
              <ClosedCompanyNotice />
              {/* #1606: once, a sign-in by code made an account without a name */}
              <NameAsk />
              {/* #1669: removed from a company — its unsent changes are still here */}
              <RemovedCompanyNotice />
              {/* spec 42 S34: the sheet «Компании» and «Вы в «B»» after a switch (#1673) */}
              <CompanySheetHost />
              <CameraAccessHost />
              {/* #4821: a document on the web — to look at first, print only by a press inside */}
              <DocViewerHost />
              <CompanySwitchNotice />
              {/* #1912: looks for an over-the-air update (phone builds only) */}
              <UpdateDriver />
            </View>
          </View>
        </NavMenuProvider>
      </ToastProvider>
    </View>
  );
}

/** a failure anywhere under the root: the crash screen, not a white one (#1555; it stands outside the providers, so it needs none) */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <CrashScreen {...props} />;
}

export default function RootLayout() {
  const [loaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  // never a blank frame (#654, #1046): until the fonts, the theme, the language and the company's cache are read,
  // the boot layer shows the brand in the system's theme
  if (!loaded) return <BootRoot fontsReady={false} />;
  return (
    <BootRoot fontsReady>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <I18nProvider>
            <AuthProvider>
              {/* #5370: signed in, no answer about the companies and none known here — «Нет связи», never the demo */}
              <CompanyGate>
              <StoreProvider readError={(retry, salvage, notSaved) => <StorageReadError onRetry={retry} onSalvage={salvage} notSaved={notSaved} />}>
                <HintsProvider>
                  {/* pushes: a tap opens its record; the token is registered again (docs/specs/27-push.md §5) */}
                  <PushBridge />
                  <Shell />
                </HintsProvider>
              </StoreProvider>
              </CompanyGate>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </BootRoot>
  );
}
