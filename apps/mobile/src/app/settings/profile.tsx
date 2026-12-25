import { useState } from "react";
import { View } from "react-native";
import { size } from "@octo/design-tokens";
import { router } from "expo-router";
import { useStore } from "@/data/store";
import { useAuth } from "@/cloud/auth";
import { syncErrorKey } from "@/data/syncErrorText";
import type { Role } from "@/data/types";
import { roleLabelKey } from "@/features/team";
import { useI18n } from "@/i18n";
import { roleHome } from "@/nav/roles";
import { goTo } from "@/nav/go";
import { ClosedCompanies } from "@/features/ClosedCompanyView";
import { Button, StatusChip, TextField } from "@/ui/controls";
import { SelectField } from "@/ui/selectField";
import { useToast } from "@/ui/overlays";
import { useQueueLine } from "@/ui/queueLine";
import { Icon, T } from "@/ui/primitives";
import { waitingWords } from "@/ui/queueLineRules";
import { openSyncSheet } from "@/ui/syncState";
import { useTheme } from "@/theme/ThemeProvider";
import { Card, Divider, FieldGroup, ListRow, Screen, SectionTitle } from "@/ui/surfaces";
import { useHelp } from "@/features/help/useHelp";
import { AppSettingsSections } from "./index";
import { useSignOutAsk } from "@/features/SignOutAskView";

/**
 * «Профиль и настройки» (spec 87 §3, #5230: one screen instead of «Профиль и аккаунт» and «Настройки приложения»).
 * The profile card of «Ещё» and of the side menu opens it: the name, the account and sync, my signature for contracts,
 * the role, the app settings (AppSettingsSections of ./index) and, at the very bottom, deleting the account.
 * The old address /settings redirects here.
 */
export default function Profile() {
  const { t } = useI18n();
  const { role, setRole, mode, companyName, availableRoles, queue, syncError, refresh, loading, db, setMyName } = useStore();
  const say = useQueueLine();
  const { c } = useTheme();
  const waits = waitingWords(queue)?.map((w) => t(w.key, { n: w.n }));
  const auth = useAuth();
  const help = useHelp("profileSettings");
  const toast = useToast();
  const signOutAsk = useSignOutAsk();
  // my name (#1606): what colleagues see and what the company's signature carries; saved at once, offline through the queue
  const myName = db.members.find((m) => m.id === db.me)?.name ?? "";
  const [name, setName] = useState<string | null>(null);
  const shown = name ?? myName;
  const changed = name !== null && name.trim() !== "" && name.trim() !== myName;
  const saveName = () => {
    const undo = setMyName(name ?? "");
    setName(null);
    toast.show(t("profile.name.saved"), undo);
  };
  // the profile sits above the tabs: go DOWN to the new role's home (dismissTo), navigate would leave this card on top
  // (lesson of #274; goTo = dismissTo when it can, else replace)
  // the store says why it did not read (no network, my live changes go first, the read failed) — say it, not silence (#5362)
  const refreshNow = async () => {
    if (loading) return;
    const no = await refresh();
    if (!no) return;
    if (no.why === "offline") toast.show(t("account.refreshOffline"));
    else if (no.why === "waits") toast.show(t("account.refreshWaits", { n: no.n }));
    else toast.show(t(syncErrorKey(no.error) === "account.syncErr.network" ? "account.refreshFailed.network" : "account.refreshFailed.server"));
  };
  const changeRole = (r: Role) => {
    setRole(r);
    goTo(`/${roleHome[r]}`);
  };
  return (
    <Screen
      form
      title={t("nav.profile")}
      help={help}
      testID="profile"
      more={mode === "cloud" ? [{ key: "refresh", label: t("account.refresh"), icon: "sync", testID: "profile-refresh" }] : undefined}
      onMore={() => void refreshNow()}
    >
      {db.members.some((m) => m.id === db.me) ? (
        <FieldGroup title={t("profile.name.title")} testID="profile-name-group">
          <TextField type="name" label={t("profile.name.label")} value={shown} onChangeText={setName} onSubmit={changed ? saveName : undefined} testID="profile-name" />
          <T v="caption" tone="mut">
            {t("profile.name.hint")}
          </T>
          {changed ? <Button testID="profile-name-save" label={t("profile.name.save")} icon="check" variant="primary" onPress={saveName} /> : null}
        </FieldGroup>
      ) : null}
      <SectionTitle title={t("account.title")} />
      <Card>
        {mode === "cloud" ? (
          <>
            <T v="body" w="semibold">
              {companyName}
            </T>
            <T v="caption" tone="mut">
              {auth.email}
            </T>
            {/* #5362: what has not gone is said by the sync line alone; here — «all is well», or that the server's data did not come
                (an icon + a word, rule 2) */}
            {say ? null : syncError ? <StatusChip status="bad" label={t("account.syncErr.network")} soft /> : !queue.length ? <StatusChip status="ok" label={t("account.synced")} soft /> : null}
            {/* what waits is opened from here too: after «Понятно» on the plan's card the line says nothing about it */}
            {waits ? (
              <View testID="profile-waiting">
                <ListRow title={waits[0]!} subtitle={waits[1]} lines={0} left={<Icon name="send" s={size.iconSm} color={c.mut} />} onPress={openSyncSheet} />
              </View>
            ) : null}
          </>
        ) : auth.session ? (
          <>
            <T v="caption" tone="mut">
              {auth.email} · {t("account.noCompany")}
            </T>
            {/* 7а-3 «в»: the company was closed by its owner, and what still waits for it (docs/specs/22 §3.6) */}
            <ClosedCompanies />
            <Button label={t("company.create")} icon="plus" onPress={() => router.push("/auth/company")} />
          </>
        ) : (
          <>
            <T v="caption" tone="mut">
              {t("account.demo")}
            </T>
            <Button label={t("account.signIn")} icon="user" variant="secondary" onPress={() => router.push("/auth/sign-in")} />
          </>
        )}
        {/* E2b-2 (docs/specs/07): the employee's own signature for contracts */}
        <Divider />
        <View testID="profile-signature">
          <ListRow title={t("est.sig.settingsRow")} lines={0} onPress={() => router.push("/estimate/signature")} />
        </View>
      </Card>

      {availableRoles.length > 1 ? (
        <Card>
          {/* a kept value of the settings is a field with a menu (DS А2, as «Тема» and «Язык», A16): four equal segments cut
              «Диспет…», «Директ…» on 390 (#2829); a list of rows on the screen moved to another role on a stray tap */}
          <SelectField<Role>
            label={t("more.role")}
            testID="profile-role"
            value={role}
            onChange={changeRole}
            items={(["tech", "dispatcher", "director", "sales"] as Role[]).filter((r) => availableRoles.includes(r)).map((r) => ({ key: r, label: t(roleLabelKey(r, db.members.find((m) => m.id === db.me))) }))}
          />
          <T v="caption" tone="mut">
            {t("role.hint")}
          </T>
        </Card>
      ) : null}

      <AppSettingsSections />

      {/* #5362: what changes who is signed in stands apart, at the bottom */}
      {auth.session ? (
        <Card>
          {/* #1673 (founder's check 18.11): a person with one company had no way to a second one */}
          {mode === "cloud" && auth.memberships.length >= 1 ? (
            <Button testID="account-create-company" label={t("account.createAnother")} icon="plus" variant="secondary" onPress={() => router.push("/auth/company?new=1")} />
          ) : null}
          <Button testID="account-sign-out" label={t("account.signOut")} variant="ghost" onPress={signOutAsk.ask} />
        </Card>
      ) : null}

      {/* 7а-2b (S22, Apple 5.1.1(v)): the very bottom; signed in with or without a company, and in the demo (it explains) */}
      <Card>
        <View testID="settings-delete-account">
          <View testID="acct-row">
            <ListRow title={t("acct.title")} subtitle={t("acct.row")} lines={0} onPress={() => router.push("/settings/delete-account")} />
          </View>
        </View>
      </Card>
      {signOutAsk.sheet}
    </Screen>
  );
}
