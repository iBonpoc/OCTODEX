/**
 * #5330: «Send the client a copy» by the signature of a signed estimate or change order — SMS / e-mail from this phone, or the
 * link copied, the same way the app sends its links. The link is asked when the sheet opens (the window of SMS / mail then opens
 * on the press itself); while the signature is still on the phone the rows wait and say why. Only for who may (signedCopyRule).
 * The sheet stands at the screen's level (`SignedCopyHost`): the card with the button goes when the signature is undone, the open
 * sheet stays and says the document is not signed.
 */
import { createContext, useContext, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { rhythm, space } from "@octo/design-tokens";
import { APP_NAME } from "@/config/product";
import type { SignedCopyLink, SignedDoc } from "@/cloud/signedCopyLink";
import { useStore } from "@/data/store";
import type { ID } from "@/data/types";
import { clientLink, copyText, openEmail, openSms } from "@/features/sendEstimate";
import { companyForPortal } from "@/cloud/portal";
import { sameClient } from "@/features/clients";
import { docNumberOf, retryOf, signedCopyMessage, signedNow } from "@/features/signedCopyRule";
import { useI18n, type DictKey } from "@/i18n";
import type { DocLang } from "@/i18n/translate";
import { canOpen } from "@/nav/roles";
import { useDevice } from "@/theme/ThemeProvider";
import { ActionList, type ActionItem } from "@/ui/actionList";
import { Button } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { GroupHead } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { Card } from "@/ui/surfaces";

/** where the changes the server keeps refusing are retried or dropped (features/StuckOps) */
const QUEUE = "/settings/profile";

interface Props {
  doc: SignedDoc;
  customerId: ID;
  /** the client's language (rule 7) */
  lang: DocLang;
}

const OpenCopy = createContext<(p: Props) => void>(() => {});

/** around a screen that shows `SignedCopy`: it holds the sheet */
export function SignedCopyHost({ children }: { children: ReactNode }) {
  const [of, setOf] = useState<Props | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <OpenCopy.Provider
      value={(p) => {
        setOf(p);
        setOpen(true);
      }}
    >
      {children}
      {of ? <CopySheet key={`${of.doc.id}:${of.customerId}`} {...of} visible={open} onClose={() => setOpen(false)} /> : null}
    </OpenCopy.Provider>
  );
}

/** `main` — the card's own button («Подписать договор», «PDF клиенту»): the two stand in ONE row (#5372, `ButtonPair keepRow`) */
export function SignedCopy({ main, ...props }: Props & { main?: ComponentProps<typeof Button> }) {
  const store = useStore();
  const { t } = useI18n();
  const openSheet = useContext(OpenCopy);
  // as the button next to it: by the company's signature of an estimate — the whole width on a phone; a change order's card — by its words
  const { device } = useDevice();
  const full = props.doc.kind === "estimate" && device === "phone";
  const customer = store.db.customers.find((c) => c.id === props.customerId);
  if (!customer) return main ? <ButtonPair main={main} /> : null;
  const to = `/client/${customer.id}`;
  const open = () => openSheet(props);
  const button = (b: ComponentProps<typeof Button>) => (main ? <ButtonPair keepRow main={main} second={b} /> : <Button {...b} full={full} />);
  if (customer.phone || customer.email)
    return (
      <View testID="signed-copy" style={{ gap: space[2] }}>
        {button({ testID: "signed-copy-send", label: t(main ? "copy5330.sendShort" : "copy5330.send"), accessibilityLabel: t(main ? "copy5330.sendShortA11y" : "copy5330.send"), icon: "send", variant: "secondary", onPress: open })}
      </View>
    );
  // rule 33: nobody to send to — what is wrong, what to do, the way there; the link itself can still be copied
  const note = (
    <StatusNote testID="signed-copy-nocontact" tone="warn" action={canOpen(store.role, to) ? { label: t("client.addContact"), onPress: () => router.push(to as never), testID: "signed-copy-add-contact" } : undefined}>
      {t("copy5330.noContact")}
    </StatusNote>
  );
  // #5372: in a pair the warning stands UNDER the row — never between the signature and «Подписать договор»
  return (
    <View testID="signed-copy" style={{ gap: space[2] }}>
      {main ? null : note}
      {button({ testID: "signed-copy-link", label: t("est.menu.copyLink"), icon: "link", variant: "secondary", onPress: open })}
      {main ? note : null}
    </View>
  );
}

function CopySheet({ doc, customerId, lang, visible, onClose }: Props & { visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [made, setMade] = useState<{ of: string; link?: SignedCopyLink }>({ of: "" });
  const [attempt, setAttempt] = useState(0);
  const of = `${doc.kind}:${doc.id}:${customerId}`;
  const { number, seq } = docNumberOf(store.db, doc);
  const now = signedNow(store.db, doc);
  useEffect(() => {
    if (!visible) return;
    let live = true;
    setMade({ of });
    void store.signedCopyLink(doc, customerId).then((link) => {
      if (!live) return;
      setMade({ of, link });
      // another client on the server — read him
      if (!link.ok && link.reason === "client_changed") void store.refresh();
      // a change order just sent has its number on the server only — read it for the message
      if (link.ok && doc.kind === "changeOrder" && !number) void store.refresh();
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, of, store.online, now.signed, attempt]);
  // a link is of the client it was made for — never shown or sent for another one
  const link = made.of === of ? made.link : undefined;
  const url = link?.ok ? clientLink(link.token) : undefined;
  const customer = store.db.customers.find((c) => c.id === customerId);
  // the company as the client's page names it (dba first)
  const msg = url ? signedCopyMessage(lang, { kind: doc.kind, company: companyForPortal(store.db, store.companyName ?? APP_NAME).name, number, seq, link: url }) : undefined;
  // no link will come: the words alone, no ways to send — by what the phone has now first
  const never = !now.signed
    ? "unsigned"
    : !sameClient(store.db, customerId, now.customerId)
      ? "client_changed"
      : link && !link.ok && (link.reason === "none" || link.reason === "unsigned" || link.reason === "client_changed")
        ? link.reason
        : undefined;
  const stuck = !never && !!link && !link.ok && link.reason === "stuck";
  const failed = !never && !stuck && link && !link.ok ? link.reason : undefined;
  const why = url ? undefined : t("estSend.making");
  /** rule 33: «Повторить» right here — for an estimate the server does not know as signed, after reading the server */
  const retry = (reason: Extract<SignedCopyLink, { ok: false }>["reason"]) => {
    const how = retryOf(doc.kind, reason);
    if (!how) return undefined;
    return {
      label: t("load.failed.retry"),
      testID: "signed-copy-retry",
      onPress: () => {
        setMade({ of });
        void (how === "refresh" ? store.refresh() : Promise.resolve()).finally(() => setAttempt((n) => n + 1));
      },
    };
  };
  const go = (how: () => Promise<void>, done?: string) => () => {
    if (!url) return;
    void how().then(
      () => (done ? toast.show(done) : undefined),
      () => toast.show(t("err.linkSend"), undefined, { tone: "bad" }),
    );
  };
  const ways: ActionItem[] = [
    ...(customer?.phone ? [{ key: "sms", title: `${t("ue.sendSms")} · ${customer.phone}`, subtitle: t("ue.sendWays.smsHint"), icon: "sms" as const, dim: why, onPress: go(() => openSms(customer.phone, msg!.text)) }] : []),
    ...(customer?.email ? [{ key: "email", title: `${t("ue.sendEmail")} · ${customer.email}`, subtitle: t("ue.sendWays.emailHint"), icon: "mail" as const, dim: why, onPress: go(() => openEmail(customer.email!, msg!.subject, msg!.text)) }] : []),
    { key: "copy", title: t("est.menu.copyLink"), icon: "link", dim: why, onPress: go(() => copyText(url!), t("ue.linkCopied")) },
  ];
  return (
    <Sheet visible={visible} onClose={onClose} title={t("copy5330.send")}>
      <View testID="signed-copy-sheet" style={{ gap: space[3] }}>
        <T v="caption" tone="mut">
          {[customer?.name, t(`ue.sendWays.lang.${lang}` as DictKey)].filter(Boolean).join(" · ")}
        </T>
        {never ? (
          <StatusNote testID="signed-copy-none" tone="info" action={never === "none" ? retry(never) : undefined}>
            {t(never === "client_changed" ? "copy5330.client_changed" : never === "unsigned" ? "copy5330.unsigned" : doc.kind === "estimate" ? "copy5330.none.estimate" : "copy5330.none.changeOrder")}
          </StatusNote>
        ) : stuck ? (
          // rule 33: the way to the queue's unsent changes, as the queue's own line does
          <StatusNote
            testID="signed-copy-stuck"
            tone="warn"
            action={
              canOpen(store.role, QUEUE)
                ? {
                    label: t("ql.toStuck"),
                    testID: "signed-copy-queue",
                    onPress: () => {
                      onClose();
                      router.push(QUEUE);
                    },
                  }
                : undefined
            }
          >
            {t("copy5330.stuck")}
          </StatusNote>
        ) : failed ? (
          <StatusNote testID="signed-copy-failed" tone="warn" action={retry(failed)}>
            {t(`copy5330.${failed}` as DictKey)}
          </StatusNote>
        ) : (
          <>
            {msg ? (
              <View testID="signed-copy-preview">
                <Card>
                  <T v="body" numberOfLines={3}>
                    {msg.text}
                  </T>
                </Card>
              </View>
            ) : null}
            <View style={{ gap: rhythm.headGap }}>
              <GroupHead title={t("ue.sendWays.title")} />
              <ActionList label={t("ue.sendWays.title")} items={ways} testID="copy-way" />
            </View>
          </>
        )}
        {store.mode === "demo" ? <StatusNote tone="info">{t("ue.demoLink")}</StatusNote> : null}
      </View>
    </Sheet>
  );
}
