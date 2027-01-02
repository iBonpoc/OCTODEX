/**
 * «Ещё → Компания → Лиды → Приём заявок» (step 16, docs/specs/34-lead-intake.md §3в, PR 3): the company's request form
 * (a link for its site, Google Business Profile, Facebook, a QR) and a key for Zapier / Make; the journal of requests and
 * «Принять / Отклонить» for the held ones. Cloud only and online: the server makes links and keys (like «Команда»).
 * The director changes the ways in (owner / admin); the office reads the journal and decides held requests (T112).
 * The top line says in words whether the form takes requests — never silently «on» without the IP secret on the server (director 08.11).
 */
import { ToggleRow } from "@/ui/toggleRow";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useAuth } from "@/cloud/auth";
import { useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { WEB_APP_URL } from "@/config/backend";
import { fetchIntakeStatus } from "@/cloud/intake";
import { createEndpoint, decideEvent, listEndpoints, listEvents, rotateEndpoint, setEndpoint } from "@/cloud/intakeSettings";
import { formLink, formPreview, heldFirst, heldReasonKey, readiness, READINESS_TONE, siteSnippet, type IntakeEndpoint, type IntakeEvent } from "@/features/intakeSettings";
import { copyText, shareText } from "@/features/sendEstimate";
import { isPageWay, thumbtackSource } from "@/features/thumbtack";
import { Button, ChoiceChips, ReadOnly, StatusChip, Toggle } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Card, CardList, Empty, Screen, SectionTitle } from "@/ui/surfaces";
import { CardGrid, ListCard } from "@/ui/listCard";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { ActionRow } from "@/ui/multiValueField";
import { SheetFooter } from "@/ui/sheetFooter";
import { ButtonPair } from "@/ui/pairs";

export default function CompanyIntake() {
  const store = useStore();
  const auth = useAuth();
  const { t, day, time } = useI18n();
  const toast = useToast();
  const help = useHelp("intake");
  const back = () => (router.canGoBack() ? router.back() : router.replace("/company/leads"));
  const cloud = store.mode === "cloud";
  const companyId = auth.company?.companyId;
  const director = store.role === "director";
  const [eps, setEps] = useState<IntakeEndpoint[] | null>(null);
  const [events, setEvents] = useState<IntakeEvent[]>([]);
  const [status, setStatus] = useState<{ ipSecret: boolean; captchaSecret: boolean } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [sourceId, setSourceId] = useState<string>("");
  const [shownKey, setShownKey] = useState<string | null>(null);
  const [ask, setAsk] = useState<IntakeEndpoint | null>(null);
  const [held, setHeld] = useState<IntakeEvent | null>(null);
  // always the production site: a link made on a PR preview would die with the preview (security-check #422 №1)
  const origin = WEB_APP_URL;
  const latch = useRef(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    if (!cloud || !companyId) return;
    fetchIntakeStatus().then(setStatus).catch(() => setStatus(null));
    try {
      const [e, ev] = await Promise.all([director ? listEndpoints(companyId) : Promise.resolve([]), listEvents(companyId)]);
      setEps(e);
      setEvents(ev);
      setLoadFailed(false);
    } catch {
      // never offer «Создать» on a failed read: a second form / key would be made (review #422 №1)
      setLoadFailed(true);
    }
  }, [cloud, companyId, director]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
  }, [load]);

  if (!cloud || !companyId) {
    return (
      <Screen title={t("intake.set.title")} help={help} back={back}>
        <View testID="intake-cloud-only">
          <Empty icon="inbox" title={t("intake.set.cloudOnly")} hint={t("intake.set.cloudOnlyHint")} />
        </View>
      </Screen>
    );
  }
  const sources = store.db.sources.filter((s) => s.active !== false);
  const form = eps?.find((e) => e.kind === "form");
  // #5582: a way in the Thumbtack screen made is its own; every other key (one made for Zapier with that source too) stays here
  const thumbtackId = thumbtackSource(store.db.sources)?.id;
  const hook = eps?.find((e) => e.kind === "webhook" && !isPageWay(e));
  const ready = readiness(status, form, director);
  const link = form?.publicToken ? formLink(origin, form.publicToken) : "";
  const preview = formPreview(form);
  const run = async (fn: () => Promise<void>, done?: string) => {
    if (!store.online) return toast.show(t("intake.set.needOnline"), undefined, { tone: "bad" });
    if (latch.current) return; // a double tap runs once (review #422 №3)
    latch.current = true;
    setBusy(true);
    try {
      await fn();
      await load();
      if (done) toast.show(done);
    } catch {
      toast.show(t("intake.set.failed"), undefined, { tone: "bad" });
    } finally {
      latch.current = false;
      setBusy(false);
    }
  };
  const pickSource = sourceId || sources[0]?.id || "";

  return (
    <Screen title={t("intake.set.title")} help={help} back={back}>
      <CardList>
        <Card>
          <View testID="intake-readiness" style={{ gap: space[2] }}>
            <StatusChip status={READINESS_TONE[ready]} label={t(`intake.set.ready.${ready}` as DictKey)} />
            <T v="caption" tone="mut">{t(`intake.set.readyHint.${ready}` as DictKey)}</T>
          </View>
        </Card>

        {thumbtackId ? (
          <ListGroup>
            <GroupRow testID="intake-thumbtack" title={t("tt.title")} subtitle={t("tt.entryHint")} subtitleLines={2} lead={{ icon: "link" }} chevron onPress={() => router.push("/company/intake/thumbtack")} />
          </ListGroup>
        ) : null}

        {director && (eps === null || loadFailed) ? (
          <Card>
            <View testID="intake-loading">
              {loadFailed ? (
                <Empty icon="alert" title={t("intake.set.loadFailed")} action={<Button label={t("intake.retry")} variant="secondary" onPress={() => load()} />} />
              ) : (
                <Empty icon="clock" title={t("portal.loading")} />
              )}
            </View>
          </Card>
        ) : null}
        {director && eps !== null && !loadFailed ? (
          <>
            <SectionTitle title={t("intake.set.form")} />
            <Card>
              {form ? (
                <View testID="intake-form-card" style={{ gap: space[3] }}>
                  <ReadOnly value={busy}>
                    <Toggle label={t("intake.set.enabled")} on={form.enabled} onChange={(on) => run(() => setEndpoint(form.id, { enabled: on }))} />
                    {/* #3691: the SMS consent box is always on the form (CTIA, decision 11.11) — no switch for it here */}
                    {/* #3360: Cloudflare Turnstile on the form's page — on by default; off — no check, every request is a lead */}
                    <ToggleRow variant="row" testID="intake-captcha-toggle" label={t("c3360.captcha")} caption={t("c3360.captchaHint")} value={form.captcha}
                      onChange={(on) => run(() => setEndpoint(form.id, { captcha: on }))} />
                  </ReadOnly>
                </View>
              ) : (
                <View testID="intake-form-new" style={{ gap: space[3] }}>
                  <T v="caption" tone="mut">{t("intake.set.formHint")}</T>
                  <T v="caption" tone="mut">{t("intake.set.source")}</T>
                  <ChoiceChips items={sources.map((s) => ({ key: s.id, label: s.name }))} value={pickSource} onChange={setSourceId} />
                  <Button label={t("intake.set.makeForm")} full disabled={busy || !pickSource} onPress={() => run(async () => void (await createEndpoint(companyId, "form", pickSource)))} />
                </View>
              )}
            </Card>
            {/* #3065 (DS §7.5): the link's actions are rows of one group, not a column of buttons; «Новая ссылка» (the old one stops) —
                the last row, a red word, asked first */}
            {form ? (
              <View style={{ gap: space[2] }}>
                <ListGroup testID="intake-form-actions">
                  {/* #3074: the form as the homeowner sees it (preview — nothing is sent from it); off — said, nothing opens (the server
                      shows no page of an off form); no link yet — no row. A copy while off still copies (the code goes on a site ahead),
                      its toast says the link does not work yet — one rule for the three rows */}
                  {preview.href || preview.off ? <GroupRow testID="intake-open-form" title={t("c3074.open")} subtitle={preview.off ? t("intake.set.formOff") : t("c3074.openHint")} subtitleLines={2} lead={{ icon: "eye" }}
                    chevron={!!preview.href} onPress={() => (preview.href ? router.push(preview.href as never) : toast.show(t("c3074.openOff"), undefined, { tone: "bad" }))} /> : null}
                  <GroupRow testID="intake-copy-link" title={t("intake.set.copyLink")} subtitle={form.enabled ? link : t("intake.set.formOff")} subtitleLines={2} lead={{ icon: "link" }}
                    onPress={() => void copyText(link).then(() => toast.show(preview.off ? t("c3074.copiedOff") : t("intake.set.copiedLink")))} />
                  <GroupRow testID="intake-share" title={t("intake.set.share")} subtitle={form.enabled ? undefined : t("intake.set.formOff")} wrap lead={{ icon: "share" }} onPress={() => (preview.off ? toast.show(t("c3074.shareOff"), undefined, { tone: "bad" }) : shareText(t("intake.set.shareText"), link))} />
                  <GroupRow testID="intake-copy-code" title={t("intake.set.copyCode")} subtitle={form.enabled ? t("intake.set.codeHint") : t("intake.set.formOff")} subtitleLines={2} lead={{ icon: "doc" }}
                    onPress={() => void copyText(siteSnippet(link, t("intake.title"))).then(() => toast.show(preview.off ? t("c3074.copiedOff") : t("intake.set.copiedCode")))} />
                </ListGroup>
                {/* while it saves the row stays where it is, off (nothing jumps under the finger, DS §14.4) */}
                <ReadOnly value={busy}>
                  <ListGroup>
                    <View testID="intake-rotate">
                      <ActionRow inGroup tone="bad" label={t("intake.set.rotate")} onPress={() => setAsk(form)} />
                    </View>
                  </ListGroup>
                </ReadOnly>
              </View>
            ) : null}

            <SectionTitle title={t("intake.set.hook")} />
            <Card>
              <View testID="intake-hook-card" style={{ gap: space[3] }}>
                <T v="caption" tone="mut">{t("intake.set.hookHint")}</T>
                {hook ? (
                  <>
                    <T v="body">{t("intake.set.keyEnds", { hint: hook.tokenHint })}</T>
                    <ReadOnly value={busy}>
                      <Toggle label={t("intake.set.enabled")} on={hook.enabled} onChange={(on) => run(() => setEndpoint(hook.id, { enabled: on }))} />
                    </ReadOnly>
                  </>
                ) : (
                  <Button label={t("intake.set.makeKey")} variant="secondary" full disabled={busy || !pickSource}
                    onPress={() => run(async () => setShownKey((await createEndpoint(companyId, "webhook", pickSource)).token))} />
                )}
              </View>
            </Card>
            {/* «Новый ключ» (the old one stops) — like «Новая ссылка»: the last row, a red word, asked first (DS §7.5) */}
            {hook ? (
              <ReadOnly value={busy}>
                <ListGroup>
                  <View testID="intake-new-key">
                    <ActionRow inGroup tone="bad" label={t("intake.set.newKey")} onPress={() => setAsk(hook)} />
                  </View>
                </ListGroup>
              </ReadOnly>
            ) : null}
          </>
        ) : null}

        <SectionTitle title={t("intake.set.journal")} />
        {events.length ? (
          <CardGrid>
            {heldFirst(events).map((e) => (
              <ListCard
                key={e.id}
                sheet={e.status === "held"}
                density="compact"
                testID={`intake-event-${e.id}`}
                lead={{ kind: "icon", icon: "inbox" }}
                title={e.name || e.phone || e.email || t("intake.set.noName")}
                when={`${day(e.at)} ${time(e.at)}`}
                status={{ tone: e.status === "held" ? "warn" : e.status === "accepted" || e.status === "merged" ? "ok" : "neutral", label: t(`intake.set.st.${e.status}` as DictKey) }}
                onPress={e.status === "held" ? () => setHeld(e) : e.leadId ? () => router.push(`/lead/${e.leadId}`) : undefined}
              />
            ))}
          </CardGrid>
        ) : (
          <T v="caption" tone="mut">{t("intake.set.noEvents")}</T>
        )}
      </CardList>

      {/* closed only by «Готово»: a tap beside it would lose the key for good (security-check #422 №2) */}
      <Sheet visible={!!shownKey} canClose={false} onClose={() => {}} title={t("intake.set.keyTitle")}>
        <View testID="intake-key-sheet" style={{ gap: space[3] }}>
          <T v="caption" tone="mut">{t("intake.set.keyOnce")}</T>
          <T v="body" tabular>{shownKey ?? ""}</T>
          <SheetFooter>
            <ButtonPair
              main={{ label: t("intake.set.copyKey"), icon: "copy", onPress: () => shownKey && copyText(shownKey).then(() => toast.show(t("intake.set.copied"))) }}
              second={{ label: t("intake.set.keyDone"), variant: "secondary", onPress: () => setShownKey(null) }}
            />
          </SheetFooter>
        </View>
      </Sheet>

      <Sheet visible={!!ask} onClose={() => setAsk(null)} title={ask?.kind === "webhook" ? t("intake.set.newKey") : t("intake.set.rotate")}>
        <View testID="intake-rotate-sheet" style={{ gap: space[3] }}>
          <T v="body">{ask?.kind === "webhook" ? t("intake.set.newKeyAsk") : t("intake.set.rotateAsk")}</T>
          <Button label={ask?.kind === "webhook" ? t("intake.set.newKey") : t("intake.set.rotate")} variant="danger" full disabled={busy}
            onPress={() => {
              const ep = ask;
              setAsk(null);
              if (ep) run(async () => {
                const r = await rotateEndpoint(ep.id);
                if (ep.kind === "webhook") setShownKey(r.token);
              });
            }} />
        </View>
      </Sheet>

      <Sheet visible={!!held} onClose={() => setHeld(null)} title={t("intake.set.heldTitle")}>
        <View testID="intake-held-sheet" style={{ gap: space[3] }}>
          <T v="caption" tone="mut">{t(heldReasonKey(held?.reason))}</T>
          {[held?.name, held?.phone, held?.email, held?.message].filter(Boolean).map((x, i) => <T key={i} v="body">{x}</T>)}
          <SheetFooter>
            <ButtonPair
              main={{ label: t("intake.set.accept"), disabled: busy, onPress: () => { const e = held; setHeld(null); if (e) run(async () => void (await decideEvent(e.id, true)), t("intake.set.accepted")); } }}
              second={{ label: t("intake.set.reject"), variant: "secondary", disabled: busy, onPress: () => { const e = held; setHeld(null); if (e) run(async () => void (await decideEvent(e.id, false))); } }}
            />
          </SheetFooter>
        </View>
      </Sheet>
    </Screen>
  );
}
