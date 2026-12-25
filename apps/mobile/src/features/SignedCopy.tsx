/**
 * #5330: «Send the client a copy» by the signature of a signed estimate or change order — SMS / e-mail from this phone, or the
 * link copied, the same way the app sends its links. The link is asked when the sheet opens (the window of SMS / mail then opens
 * on the press itself); while the signature is still on the phone the rows wait and say why. Only for who may (signedCopyRule).
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { rhythm, space } from "@octo/design-tokens";
import { APP_NAME } from "@/config/product";
import type { SignedCopyLink, SignedDoc } from "@/cloud/signedCopyLink";
import { useStore } from "@/data/store";
import type { ID } from "@/data/types";
import { clientLink, copyText, openEmail, openSms } from "@/features/sendEstimate";
import { signedCopyMessage } from "@/features/signedCopyRule";
import { useI18n, type DictKey } from "@/i18n";
import type { DocLang } from "@/i18n/translate";
import { canOpen } from "@/nav/roles";
import { ActionList, type ActionItem } from "@/ui/actionList";
import { Button } from "@/ui/controls";
import { GroupHead } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { Card } from "@/ui/surfaces";

interface Props {
  doc: SignedDoc;
  customerId: ID;
  /** the client's language (rule 7) */
  lang: DocLang;
  number?: string;
}

export function SignedCopy(props: Props) {
  const store = useStore();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const customer = store.db.customers.find((c) => c.id === props.customerId);
  if (!customer) return null;
  const to = `/client/${customer.id}`;
  return (
    <View testID="signed-copy" style={{ gap: space[2] }}>
      <Button testID="signed-copy-send" label={t("copy5330.send")} icon="send" variant="secondary" full onPress={() => setOpen(true)} />
      {/* rule 33: what is wrong, what to do, the way there */}
      {!customer.phone && !customer.email ? (
        <StatusNote testID="signed-copy-nocontact" tone="warn" action={canOpen(store.role, to) ? { label: t("client.addContact"), onPress: () => router.push(to as never), testID: "signed-copy-add-contact" } : undefined}>
          {t("copy5330.noContact")}
        </StatusNote>
      ) : null}
      <CopySheet {...props} visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}

function CopySheet({ doc, customerId, lang, number, visible, onClose }: Props & { visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [made, setMade] = useState<{ of: string; link?: SignedCopyLink }>({ of: "" });
  const of = `${doc.kind}:${doc.id}:${customerId}`;
  useEffect(() => {
    if (!visible) return;
    let live = true;
    setMade({ of });
    void store.signedCopyLink(doc, customerId).then((link) => {
      if (!live) return;
      setMade({ of, link });
      // another client on the server — read him
      if (!link.ok && link.reason === "client_changed") void store.refresh();
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, of, store.online]);
  // a link is of the client it was made for — never shown or sent for another one
  const link = made.of === of ? made.link : undefined;
  const url = link?.ok ? clientLink(link.token) : undefined;
  const customer = store.db.customers.find((c) => c.id === customerId);
  const msg = url ? signedCopyMessage(lang, { kind: doc.kind, company: store.companyName ?? APP_NAME, number, link: url }) : undefined;
  // no link will come: the words alone, no ways to send
  const never = link && !link.ok && (link.reason === "none" || link.reason === "client_changed") ? link.reason : undefined;
  const why = url ? undefined : t((!link ? "estSend.making" : `copy5330.${link.ok ? "server" : link.reason}`) as DictKey);
  const go = (how: () => Promise<void>, done?: string) => () => {
    if (!url) return;
    void how().then(
      () => (done ? toast.show(done) : undefined),
      () => toast.show(t("err.linkSend")),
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
          <StatusNote testID="signed-copy-none" tone="info">
            {t(never === "client_changed" ? "copy5330.client_changed" : doc.kind === "estimate" ? "copy5330.none.estimate" : "copy5330.none.changeOrder")}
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
