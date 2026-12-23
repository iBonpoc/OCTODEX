import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Platform, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { space } from "@octo/design-tokens";
import { I18nOverride, useI18n } from "@/i18n";
import type { DocLang } from "@/i18n/translate";
import { categoryLabel } from "@/features/serviceCategories";
import { turnstileKey, useTurnstile } from "@/features/turnstile";
import {
  attribution, browserLang, canSend, fetchIntakeForm, newNonce, submitIntake, type IntakeFields, type IntakeForm,
} from "@/cloud/intake";
import { Button, TextField } from "@/ui/controls";
import { useRequiredForm } from "@/ui/requiredForm";
import { SelectField } from "@/ui/selectField";
import { ToggleRow } from "@/ui/toggleRow";
import { Banner } from "@/ui/banner";
import { useToast } from "@/ui/overlays";
import { Icon, T } from "@/ui/primitives";
import { useTheme } from "@/theme/ThemeProvider";
import { Card, CardList, Empty, FieldGroup, FormMain, ListRow, RowView, Screen } from "@/ui/surfaces";
import { legalHref } from "@/features/legal";

/**
 * The request page of a company (step 16, docs/specs/34-lead-intake.md §3): opened from the contractor's site, Google
 * Business Profile, Facebook or a QR code, in a phone browser, without the app and without signing in. The homeowner
 * leaves a phone or an email and what they need; the contractor gets a new lead with a push. The page speaks the
 * client's language (rule 7): ?lang= → the browser → the company's; EN / ES / RU chips change it.
 */
export default function IntakePage() {
  const params = useLocalSearchParams<{ token: string; lang?: string; preview?: string }>();
  // #3074: «Открыть форму ›» of «Заявки с сайта» — the contractor looks at the page; the note is in the app's language (theirs,
  // not the homeowner's), and nothing can be sent
  const { t: appT } = useI18n();
  const preview = params.preview === "1" ? appT("c3074.previewNote") : undefined;
  const token = String(params.token ?? "");
  const [form, setForm] = useState<IntakeForm | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [lang, setLang] = useState<DocLang | null>(params.lang === "en" || params.lang === "es" || params.lang === "ru" ? params.lang : browserLang());
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFailed(false);
    fetchIntakeForm(token)
      // a form that asks for a captcha opens everywhere: where the widget cannot be (a PR preview, native) or does not answer,
      // its request waits in the journal for a person (held / no_captcha, #2012, #3313) — never «not available», never dropped
      .then((f) => setForm(f))
      .catch(() => setFailed(true));
  }, [token, attempt]);
  // #3074: the contractor's preview always has a way back — to «Заявки с сайта» when there is nothing before it
  const back = router.canGoBack() ? () => router.back() : params.preview === "1" ? () => router.replace("/company/intake") : undefined;
  if (!form) {
    // before the company is known: the browser's language (the parent's t would be the app's)
    return (
      <I18nOverride lang={lang ?? "en"}>
        <IntakeState loading={form === undefined && !failed} failed={failed} back={back} retry={() => setAttempt((n) => n + 1)} />
      </I18nOverride>
    );
  }
  return (
    <I18nOverride lang={lang ?? form.language}>
      <IntakeBody token={token} form={form} lang={lang ?? form.language} chosen={lang ?? undefined} setLang={setLang} back={back} search={params} preview={preview} />
    </I18nOverride>
  );
}

function IntakeState({ loading, failed, back, retry }: { loading: boolean; failed: boolean; back?: () => void; retry: () => void }) {
  const { t } = useI18n();
  return (
    <Screen title={t("intake.title")} back={back}>
      <View testID="intake-state">
        {loading ? (
          <Empty icon="clock" title={t("portal.loading")} />
        ) : failed ? (
          <Empty icon="alert" title={t("intake.error")} action={<Button label={t("intake.retry")} onPress={retry} variant="secondary" />} />
        ) : (
          <Empty icon="alert" title={t("intake.notFound")} />
        )}
      </View>
    </Screen>
  );
}

const EMPTY = { name: "", phone: "", email: "", address: "", city: "", state: "", zip: "", message: "", website: "" };

function IntakeBody({ token, form: intake, lang, chosen, setLang, back, search, preview }: {
  token: string; form: IntakeForm; lang: DocLang; /** #5062: the visitor's own (?lang=, the browser, the menu); none — the page is in the company's, which is no choice of theirs */ chosen?: DocLang; setLang: (l: DocLang) => void; back?: () => void;
  search: Record<string, string | string[] | undefined>;
  /** #3074: the contractor's preview — this note on top, «Отправить» sends nothing (says so) */
  preview?: string;
}) {
  const toast = useToast();
  const appNote = preview ?? "";
  const { t } = useI18n();
  const { c, name: theme } = useTheme();
  // how long the page has been open, by this device's monotonic clock (a wrong phone time changes nothing)
  const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const opened = useRef(clock());
  const sending = useRef(false);
  // #3717 (DS §11 п.3): the main button is never off — `useRequiredForm` shows «what to write» under the phone, scrolls there
  // below the header, focuses it and vibrates once
  const form = useRequiredForm();
  const nonce = useRef(newNonce());
  const [f, setF] = useState(EMPTY);
  const [categoryId, setCategoryId] = useState<string>("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof EMPTY) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  // #3313: Cloudflare Turnstile when the form asks for a captcha — only on the key's hosts (not a PR preview, not the
  // contractor's preview, not native); __e2eTurnstile: the browser runs use Cloudflare's always-pass test key
  const captchaSlot = useRef<ComponentRef<typeof View>>(null);
  const siteKey = intake.captcha && !sent
    ? turnstileKey({
      web: Platform.OS === "web",
      host: typeof location !== "undefined" ? location.hostname : undefined,
      preview: !!preview,
      forced: !!(globalThis as { __e2eTurnstile?: boolean }).__e2eTurnstile,
    })
    : null;
  const captcha = useTurnstile(captchaSlot, { siteKey, theme: theme === "dark" ? "dark" : "light", lang });

  if (sent) {
    return (
      <Screen title={t("intake.title")} back={back}>
        <View testID="intake-sent">
          <Empty icon="check" title={t("intake.sent")} hint={t("intake.sentHint", { company: intake.company })} />
        </View>
      </Screen>
    );
  }

  const ready = canSend(f);
  const send = async () => {
    // a preview never sends: the button looks as the homeowner's (#3074 design-reviewer), a tap says why nothing goes
    if (preview) return void toast.show(appNote);
    // #3717 (DS §11 п.3): no phone and no email — the form says so under the phone field, nothing goes
    if (!ready) return void form.submit([{ id: "phone", text: t("intake.needContact") }], () => {});
    form.clearAll();
    if (sending.current) return; // a double tap sends once
    sending.current = true;
    setBusy(true);
    setError(null);
    const fields: IntakeFields = { ...f, categoryId: categoryId || undefined, language: chosen, consent };
    const referrer = typeof document !== "undefined" ? document.referrer : undefined;
    try {
      // a widget still solving gets a few seconds; without an answer the request still goes and waits for a person
      const answer = await captcha.take();
      await submitIntake(token, fields, { filledMs: Math.round(clock() - opened.current), nonce: nonce.current, utm: attribution(search, referrer), captcha: answer });
      setSent(true);
    } catch {
      captcha.spent(); // an answer is good once: the retry gets a fresh one
      setError(t("intake.error")); // the same nonce on a retry: the server takes it as one request
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const langs: { key: DocLang; label: string }[] = [{ key: "en", label: "English" }, { key: "es", label: "Español" }, { key: "ru", label: "Русский" }];
  return (
    <Screen form="center" title={t("intake.title")} back={back}>
      <CardList>
        {preview ? <Banner tone="info" title={preview} testID="intake-preview" /> : null}
        {/* one rhythm under the title: languages → the company's card → the fields, 20 each (#1728; was 16 and 20) */}
        {/* the language of the form and of what the company sends back — a form value, a row with a menu (spec 56 §3 row 4) */}
        <View style={{ marginBottom: space[3] }}>
          <SelectField testID="intake-lang" label={t("intake.lang")} value={lang} items={langs} onChange={setLang} />
        </View>
        <Card>
          <T v="heading">{intake.company}</T>
          <T v="body" tone="mut">{t("intake.intro", { company: intake.company })}</T>
        </Card>
        <FieldGroup testID="intake-fields">
          <View testID="intake-name"><TextField type="name" value={f.name} onChangeText={set("name")} placeholder={t("intake.name")} label={t("intake.name")} /></View>
          <View testID="intake-phone"><TextField type="phone" value={f.phone} onChangeText={set("phone")} placeholder={t("intake.phone")} label={t("intake.phone")} field={form.field("phone")} /></View>
          <View testID="intake-email"><TextField type="email" value={f.email} onChangeText={set("email")} placeholder={t("intake.email")} label={t("intake.email")} /></View>
          <View testID="intake-address"><TextField type="street" value={f.address} onChangeText={set("address")} placeholder={t("intake.address")} label={t("intake.address")} /></View>
          <RowView>
            <View style={{ flex: 2 }}><TextField type="city" value={f.city} onChangeText={set("city")} placeholder={t("intake.city")} label={t("intake.city")} /></View>
            <View style={{ flex: 1 }}><TextField type="state" value={f.state} onChangeText={set("state")} placeholder={t("intake.state")} label={t("intake.state")} /></View>
            <View style={{ flex: 1 }}><TextField type="zip" value={f.zip} onChangeText={set("zip")} placeholder={t("intake.zip")} label={t("intake.zip")} /></View>
          </RowView>
          {intake.categories.length > 1 ? (
            <SelectField
              testID="intake-category"
              label={t("intake.service")}
              value={categoryId || null}
              items={intake.categories.map((c) => ({ key: c.id, label: categoryLabel({ id: c.id, seedKey: c.key, name: c.name, position: 0 }, t as never) }))}
              onChange={setCategoryId}
            />
          ) : null}
          <View testID="intake-message"><TextField type="note" value={f.message} onChangeText={set("message")} placeholder={t("intake.message")} label={t("intake.message")} /></View>
          {/* people never see this field; a bot fills every field it finds */}
          {/* display none: no Tab stop and no autofill for a person; a bot that posts every field still fills it */}
          <View style={{ display: "none" }} aria-hidden importantForAccessibility="no-hide-descendants">
            <View testID="intake-website"><TextField type="text" value={f.website} onChangeText={set("website")} label={t("intake.hp")} /></View>
          </View>
        </FieldGroup>
        {/* #3691 (decision 11.11: «галочку ставим, это требование правил SMS (CTIA)»): the box is ALWAYS on the form — never a company
            setting — and never ticked beforehand (TCPA: express, clear and separate; spec 56 §3 row 1). Its words carry what CTIA asks
            (frequency, rates, STOP, HELP); the privacy policy is one tap away right under it */}
        <Card>
          <ToggleRow variant="row" testID="intake-consent" label={t("intake.consent", { company: intake.company })} value={consent} onChange={setConsent} />
          <View testID="intake-consent-privacy">
            <ListRow title={t("legal.privacy.title")} onPress={() => router.push(legalHref("privacy"))} />
          </View>
        </Card>
        {error ? (
          <View testID="intake-error" style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
            <Icon name="alert" color={c.status.bad.text} />
            <View style={{ flex: 1 }}><T v="caption" tone="bad">{error}</T></View>
          </View>
        ) : null}
        {/* #3313: Cloudflare's own widget (Managed — mostly «Success» without a tap) in a card right above «Send» */}
        {siteKey ? (
          <Card>
            <View ref={captchaSlot} testID="intake-captcha" />
          </Card>
        ) : null}
        {/* «Send» waits for the check (Managed may ask for a tick): the page says so instead of a silent «Sending…» */}
        {siteKey && captcha.waiting ? <View testID="intake-captcha-wait"><T v="caption" tone="mut">{t("c3313.wait")}</T></View> : null}
        <FormMain testID="intake-send">
          <Button label={busy ? t("intake.sending") : t("intake.send")} onPress={send} disabled={busy} full />
        </FormMain>
        <T v="caption" tone="mut">{t("intake.privacy", { company: intake.company })}</T>
      </CardList>
    </Screen>
  );
}
