import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/cloud/auth";
import { peekInviteKey } from "@/features/team";
import { legalErrorKey } from "@/features/legal";
import { useI18n } from "@/i18n";
import { Button, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { FieldGroup, FormMain, Screen } from "@/ui/surfaces";
import { ClosedCompanies } from "@/features/ClosedCompanyView";
import { View } from "react-native";
import { component, space } from "@octo/design-tokens";
import { BrandMark } from "@/ui/brand";
import { StatusNote } from "@/ui/statusNote";
import { MarkupInput, MarkupTitle } from "@/features/CompanyMarkupField";

/** First run after sign-in: create the company (the creator becomes the owner, lead sources are seeded). */
export default function CompanySetup() {
  const { t } = useI18n();
  const auth = useAuth();
  // spec 42 S32 (#1673): «＋ Создать компанию» in the switcher — a second company of a person who has one
  const { new: second } = useLocalSearchParams<{ new?: string }>();
  const another = second === "1" && !!auth.company;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // #2437 Б (founder 13.12, #4343): «Ваша наценка на материалы» — asked, never filled for the owner (no ready 15 %)
  const [markup, setMarkup] = useState<number | null>(null);
  const [markupBad, setMarkupBad] = useState(false);
  const [need, setNeed] = useState(false);
  useEffect(() => {
    if (auth.company && !busy && !another) router.replace("/");
  }, [auth.company, busy, another]);
  // a person who came by an invitation link joins that company instead of creating one (7-2, S21)
  useEffect(() => {
    if (another) return;
    AsyncStorage.getItem(peekInviteKey).then((v) => v && router.replace("/auth/invite")).catch(() => {});
  }, []);
  return (
    <Screen form title={t("company.title")} back={() => router.replace("/")}>
      {/* 7а-3 «в»: why there is no company any more (docs/specs/22 §3.6) */}
      <ClosedCompanies />
      {/* the app speaks for itself (DS §18.2): the GoRix mark over the form; «Создать» is yellow — the dot is ink */}
      <View testID="company-brand" style={{ alignItems: "center", paddingVertical: space[4] }}>
        <BrandMark size={component.brand.mark} screenHasPrimary />
      </View>
      <FieldGroup under testID="company-fields">
        {/* #3430: the label inside the field, up on focus; the example only in a focused empty field (#3429) */}
        <TextField type="company" value={name} onChangeText={setName} label={t("company.name")} placeholder={t("company.nameEx")} icon="home2" float />
        <T v="caption" tone="mut">
          {t("company.hint")}
        </T>
      </FieldGroup>
      <FieldGroup testID="company-markup">
        <MarkupTitle title={t("cmk.help.title")} testID="company-markup-help" />
        {/* the missing answer is the field's own error, under the field itself — the way out is the field (DS §13.2) */}
        <MarkupInput bps={markup} onChange={setMarkup} onBad={setMarkupBad} label={t("cmk.ask")} testID="company-markup-input" error={need && markup === null ? t("cmk.need") : undefined} />
        <T v="caption" tone="mut">
          {t("cmk.hint")}
        </T>
        {err ? (
          <StatusNote tone="bad">{err}</StatusNote>
        ) : null}
        <FormMain>
        <Button
          label={t("company.create")}
          icon="check"
          full
          disabled={name.trim().length < 2 || busy}
          onPress={async () => {
            // the markup is a required answer: the button says what is missing (DS §11 п.3), the company is not made without it
            if (markup === null || markupBad) return setNeed(true);
            setBusy(true);
            const e = await auth.createCompany(name.trim(), markup);
            setBusy(false);
            // no consent (7а-1): the gate asks for it; an old app with an old text — «update the app»
            const k = legalErrorKey(e);
            if (k === "legal.err.needed") router.push("/auth/terms");
            if (e) setErr(k ? t(k) : e);
            // first run (13 §3.11): «Чем вы занимаетесь?» → the company profile
            else router.replace("/auth/trade");
          }}
        />
        </FormMain>
      </FieldGroup>
    </Screen>
  );
}
