import { joinAddress } from "@/features/addressLine";
import { visitDueCents } from "@/features/visitDue";
import { lateAfterOf, companyTz } from "@/features/scheduleSettings";
import { useState } from "react";
import { Platform, View } from "react-native";
import { router } from "expo-router";
import { size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Member, Role } from "@/data/types";
import { useI18n } from "@/i18n";
import { Button, ChoiceChips, TextField, Toggle } from "@/ui/controls";
import { todayVisits, visitStatus } from "@/features/visits";
import { crewNow } from "@/features/crewList";
import { visitContext } from "@/data/selectors";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { CardList, RowView, Screen } from "@/ui/surfaces";
import { useHeldSheet } from "@/ui/heldSheet";
import { StatusNote } from "@/ui/statusNote";
import { CardGrid, ListCard } from "@/ui/listCard";
import { useDevice } from "@/theme/ThemeProvider";
import { useAuth } from "@/cloud/auth";
import { inviteMember, resendInvitation, revokeInvitation, setMemberStatus } from "@/cloud/team";
import { WEB_APP_URL } from "@/config/backend";
import { copyText, shareText } from "@/features/sendEstimate";
import { dbRoleFor, INVITE_ROLES, inviteLink, inviteRoleKey, roleLabelKey, teamErrorKey, teamList, teamMay, teamState, validInviteEmail, type TeamAct } from "@/features/team";
import { useHelp } from "@/features/help/useHelp";
import { SheetFooter } from "@/ui/sheetFooter";
import { ButtonPair } from "@/ui/pairs";

/** «Пригласить» → the link (cloud) to send by «Поделиться» or copy; email comes with the mail service (П1b) */
type LinkFor = { name: string; link: string } | null;

/** Team: who works in the company (roles), subcontractors, invite a person (wave 7-2, S21). */
export default function Team() {
  const store = useStore();
  const { db } = store;
  const { t, tn } = useI18n();
  const help = useHelp("team");
  const toast = useToast();
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("tech");
  const [kind, setKind] = useState<"employee" | "sub">("employee");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<LinkFor>(null);
  const [inviteOf, setInviteOf] = useState<Member | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/more"));
  const [editing, setEditing] = useState<Member | null>(null);
  const { device } = useDevice();
  const cloud = store.mode === "cloud";
  const companyId = auth.company?.companyId;
  const ok = name.trim().length > 1 && validInviteEmail(email) && !busy;
  const [need, setNeed] = useState(false);
  const origin = Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : WEB_APP_URL;
  const reset = () => {
    setOpen(false);
    setNeed(false);
    setName("");
    setEmail("");
    setPhone("");
    setRole("tech");
    setKind("employee");
  };
  const invite = async () => {
    const who = name.trim();
    if (!cloud) {
      const undo = store.inviteMember({ name: who, email: email.trim(), phone: phone.trim() || undefined, roles: [kind === "sub" ? "tech" : role], kind });
      toast.show(t("team.invited", { name: who }), undo);
      reset();
      return;
    }
    // the link is made by the server: it needs the network (13 §3.13)
    if (!store.online || !companyId) return toast.show(t("team.needOnline"), undefined, { tone: "bad" });
    setBusy(true);
    try {
      const r = await inviteMember(companyId, email.trim(), dbRoleFor(role, kind), who);
      reset();
      setLink({ name: who, link: inviteLink(origin, r.token) });
      store.refresh();
    } catch (e) {
      toast.show(t(teamErrorKey((e as Error).message)), undefined, { tone: "bad" });
    } finally {
      setBusy(false);
    }
  };
  /**
   * One list card per person (spec 06 §5 «Команда», PR9b): name, roles and «Субподрядчик» / «Вы» as grey tags,
   * «today» for a tech (visits count, the visit's own status — read only, as in «Бригады сейчас»), phone and email,
   * call / SMS. «Приглашён» / «Отключён» are neutral (not a problem to fix); an expired link is a warning.
   */
  const card = (m: Member) => {
    const state = teamState(m);
    const tech = m.roles.includes("tech") && state === "active";
    const vs = tech ? todayVisits(db, m.id) : [];
    const { current, next } = crewNow(vs);
    const st = current ? visitStatus(current, db.members, Date.now(), lateAfterOf(db), visitDueCents(db, current), companyTz(db.company)) : next ? visitStatus(next, db.members, Date.now(), lateAfterOf(db), visitDueCents(db, next), companyTz(db.company)) : null;
    const now = current ? visitContext(db, current) : null;
    const status =
      state === "pending" ? { tone: "neutral" as const, label: t("team.pending") }
      : state === "expired" ? { tone: "warn" as const, label: t("team.expired") }
      : state === "disabled" ? { tone: "neutral" as const, label: t("team.disabled") }
      : st ? { tone: st.status, label: t(st.label) } : undefined;
    const director = store.role === "director";
    return (
      <ListCard
        key={m.id}
        title={m.name}
        when={tech ? tn("visits.today", vs.length) : undefined}
        lead={{ kind: "initials", text: m.initials, dashed: m.kind === "sub" }}
        status={status}
        tags={[...m.roles.map((r) => t(roleLabelKey(r, m))), ...(m.kind === "sub" ? [t("team.sub")] : []), ...(m.id === db.me ? [t("team.you")] : [])]}
        facts={{
          phone: m.phone,
          email: m.email,
          now: now ? [now.customer?.name, joinAddress(now.property?.address, now.property?.city)].filter(Boolean).join(" · ") : undefined,
        }}
        // a person on the team: call / SMS only (spec 06 §5)
        contact={m.id === db.me || state !== "active" ? undefined : { phone: m.phone }}
        edge={null}
        // a switched-off person (also «pending») and anyone at work, subcontractors too, open the person's sheet
        onPress={!director ? undefined : m.disabled ? () => setEditing(m) : m.pending ? (teamMay(db, "invite", m) ? () => setInviteOf(m) : undefined) : () => setEditing(m)}
      />
    );
  };
  const people = teamList(db);
  return (
    <Screen
      title={t("team.title")}
      back={back}
      help={help}
      hintKey="team"
      // DS §12.13 «Шапка» Д-шапка-6 (ревью design/crm #2841): «Пригласить» is the screen's main action, not a «создать» — said with its word
      right={store.role === "director" ? <Button label={t("team.invite")} icon="plus" size="sm" onPress={() => setOpen(true)} /> : undefined}
    >
      {device === "phone" ? <CardList>{people.map(card)}</CardList> : <CardGrid>{people.map(card)}</CardGrid>}
      <Sheet visible={open} onClose={reset} title={t("team.invite")} dirty={!!(name || email || phone) || role !== "tech" || kind !== "employee"} onSave={() => (ok ? void invite() : setNeed(true))}>
        <View style={{ gap: space[3] }}>
          <TextField type="name" value={name} onChangeText={setName} label={t("co.personName")} placeholder={t("co.personName")} icon="user" required />
          <TextField type="email" value={email} onChangeText={setEmail} label={t("co.email")} placeholder={t("co.email")} icon="mail" required />
          {!cloud ? <TextField type="phone" value={phone} onChangeText={setPhone} label={t("co.phone")} placeholder={t("co.phone")} icon="phone" /> : null}
          <ChoiceChips
            value={kind}
            onChange={setKind}
            items={[
              { key: "employee", label: t("team.employee") },
              { key: "sub", label: t("team.sub") },
            ]}
          />
          {kind === "employee" ? (
            <>
              <T v="caption" tone="mut">
                {t("team.role")}
              </T>
              <ChoiceChips<Role> value={role} onChange={setRole} items={INVITE_ROLES.map((r) => ({ key: r, label: t(inviteRoleKey(r)) }))} />
            </>
          ) : null}
          <T v="caption" tone="mut">
            {cloud ? t("team.inviteHint.link") : t("team.inviteHint")}
          </T>
          {/* always there to press (DS §11 п.3, #1728): without a name or a whole email it says what is missing; pale only while it sends */}
          {need && !ok && !busy ? <StatusNote tone="warn">{t("form.need.invite")}</StatusNote> : null}
          <SheetFooter>
            <Button label={t("team.send")} icon="send" full disabled={busy} onPress={() => (ok ? invite() : setNeed(true))} />
          </SheetFooter>
        </View>
      </Sheet>
      <LinkSheet link={link} onClose={() => setLink(null)} />
      <InviteSheet member={inviteOf} onClose={() => setInviteOf(null)} onLink={setLink} origin={origin} />
      <MemberSheet member={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

/** the invitation link: «Поделиться» (SMS, WhatsApp, mail — the phone's own sheet) or copy */
function LinkSheet({ link, onClose }: { link: LinkFor; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const text = link ? t("team.linkMessage", { name: link.name, link: link.link }) : "";
  return (
    <Sheet visible={!!link} onClose={onClose} title={t("team.linkTitle")}>
      <View testID="invite-link" style={{ gap: space[3] }}>
        <T v="body">{link ? t("team.linkHint", { name: link.name }) : ""}</T>
        <T v="caption" tone="mut">
          {link?.link ?? ""}
        </T>
        <T v="caption" tone="mut">
          {t("team.linkExpires")}
        </T>
        <SheetFooter>
          <ButtonPair
            main={{ label: t("team.share"), icon: "send", onPress: () => link && shareText(text, link.link) }}
            second={{
              label: t("team.copy"),
              icon: "copy",
              variant: "secondary",
              onPress: async () => {
                if (!link) return;
                await copyText(link.link);
                toast.show(t("team.copied"));
              },
            }}
          />
        </SheetFooter>
      </View>
    </Sheet>
  );
}

/** a pending invitation: «Отправить ещё раз» (a new link, the old one stops) and «Отозвать приглашение» (asks first) */
function InviteSheet({ member, onClose, onLink, origin }: { member: Member | null; onClose: () => void; onLink: (l: LinkFor) => void; origin: string }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const cloud = store.mode === "cloud";
  const close = () => {
    setSure(false);
    onClose();
  };
  const run = async (f: () => Promise<void>) => {
    if (cloud && !store.online) return toast.show(t("team.needOnline"), undefined, { tone: "bad" });
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast.show(t(teamErrorKey((e as Error).message)), undefined, { tone: "bad" });
    } finally {
      setBusy(false);
    }
  };
  const resend = () =>
    run(async () => {
      if (!member) return;
      if (!cloud || !member.invitationId) {
        toast.show(t("team.resent", { name: member.name }));
        return close();
      }
      const r = await resendInvitation(member.invitationId);
      close();
      onLink({ name: member.name, link: inviteLink(origin, r.token) });
      store.refresh();
    });
  const revoke = () =>
    run(async () => {
      if (!member) return;
      if (!cloud || !member.invitationId) store.revokeInvite(member.id);
      else {
        await revokeInvitation(member.invitationId);
        store.refresh();
      }
      toast.show(t("team.revoked", { name: member.name }));
      close();
    });
  return (
    <Sheet visible={!!member} onClose={close} title={member ? `${t("team.pending")}: ${member.name}` : t("team.pending")}>
      <View testID="invite-sheet" style={{ gap: space[3] }}>
        {member?.email ? <T v="body">{member.email}</T> : null}
        {member ? (
          <T v="caption" tone={teamState(member) === "expired" ? "warn" : "mut"}>
            {teamState(member) === "expired" ? `⚠ ${t("team.expired")}` : t("team.linkExpires")}
          </T>
        ) : null}
        {sure ? <T v="body">{t("team.revokeSure")}</T> : null}
        <SheetFooter>
          {/* the question has its own pair: the way back on the left, the answer on the right (DS §7.3, rule 5) */}
          {sure ? (
            <ButtonPair
              main={{ label: t("team.revokeYes"), icon: "close", variant: "danger", armLate: true, disabled: busy, onPress: revoke }}
              second={{ label: t("common.cancel"), variant: "secondary", disabled: busy, onPress: () => setSure(false) }}
            />
          ) : (
            <ButtonPair
              main={{ label: t("team.resend"), icon: "refresh", disabled: busy, onPress: resend }}
              second={{ label: t("team.revoke"), icon: "close", variant: "ghost", disabled: busy, onPress: () => setSure(true) }}
            />
          )}
        </SheetFooter>
      </View>
    </Sheet>
  );
}

/**
 * «Сотрудник» (E2b-2, docs/specs/07): title and HIS number under the employee's signature on contracts;
 * the right to sign contracts for the company — only the owner gives or takes it (the server checks the same).
 * What I may not do to this person has no field and no button, but a line with who may (#5068, DS §13.2; `teamMay`).
 */
function MemberSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [his, setHis] = useState("");
  const [canSign, setCanSign] = useState(true);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const auth = useAuth();
  if (member && loaded !== member.id) {
    setSure(false);
    setLoaded(member.id);
    setTitle(member.title ?? "");
    setHis(member.hisNumber ?? "");
    setCanSign(member.canSignContracts !== false);
  }
  // while the sheet goes out `member` is already null: what it shows stays the same person's
  const held = useHeldSheet(member);
  // the person as the company has them now: the role or the access may change on another device while the sheet is open;
  // `member` stays what the fields were filled from
  const live = store.db.members.find((m) => m.id === held.value?.id && !m.deleted);
  const who = live ?? held.value;
  const may = (act: TeamAct) => !!who && teamMay(store.db, act, who);
  const edit = may("edit");
  const sign = may("sign");
  const dirty = !!member && (title !== (member.title ?? "") || his !== (member.hisNumber ?? "") || canSign !== (member.canSignContracts !== false));
  const save = () => {
    if (!member) return;
    toast.show(t("team.member.saved"), store.updateMember(member.id, { title, hisNumber: his, canSignContracts: sign ? canSign : undefined }));
    setLoaded(null);
    onClose();
  };
  const close = () => {
    setLoaded(null);
    onClose();
  };
  /** «Отключить» / «Включить снова» (S21): the person's records stay with the company; only the access changes */
  const setDisabled = async (disabled: boolean) => {
    if (!member) return;
    if (store.mode !== "cloud") {
      toast.show(t(disabled ? "team.disabledToast" : "team.enabledToast", { name: member.name }), store.setMemberDisabled(member.id, disabled));
      return close();
    }
    const companyId = auth.company?.companyId;
    if (!store.online || !companyId) return toast.show(t("team.needOnline"), undefined, { tone: "bad" });
    setBusy(true);
    try {
      await setMemberStatus(companyId, member.id, disabled ? "disabled" : "active");
      toast.show(t(disabled ? "team.disabledToast" : "team.enabledToast", { name: member.name }));
      store.refresh();
      close();
    } catch (e) {
      toast.show(t(teamErrorKey((e as Error).message)), undefined, { tone: "bad" });
    } finally {
      setBusy(false);
    }
  };
  // one Sheet for both kinds: a disabled person's and a working one's — the way out is the same sheet (#1163)
  const off = !!who?.disabled;
  return (
    <Sheet
      visible={!!member && !!live}
      onClose={close}
      onExited={held.onExited}
      title={who ? (off ? `${t("team.disabled")}: ${who.name}` : `${t(who.kind === "sub" ? "team.sub" : "team.member.title")}: ${who.name}`) : t("team.member.title")}
      dirty={off || !edit ? undefined : dirty}
      onSave={off || !edit ? undefined : save}
    >
      {off ? (
        <View testID="member-sheet" style={{ gap: space[3] }}>
          <T v="body">{t("team.disabledHint")}</T>
          {may("enable") ? (
            <SheetFooter>
              <Button label={t("team.enable")} full disabled={busy} onPress={() => setDisabled(false)} />
            </SheetFooter>
          ) : (
            <T v="body">{t("team.why.enable")}</T>
          )}
        </View>
      ) : !edit ? (
        <View testID="member-sheet" style={{ gap: space[3] }}>
          {who?.title ? <T v="body">{`${t("team.member.jobTitle")}: ${who.title}`}</T> : null}
          {who?.hisNumber ? <T v="body">{`${t("team.member.his")}: ${who.hisNumber}`}</T> : null}
          <T v="body">{t("team.why.owner")}</T>
        </View>
      ) : (
      <View testID="member-sheet" style={{ gap: space[3] }}>
        {who?.kind !== "sub" ? (
          <>
        <TextField type="jobTitle" value={title} onChangeText={setTitle} label={t("team.member.jobTitle")} placeholder={t("team.member.jobTitle")} />
        <TextField type="text" value={his} onChangeText={setHis} label={t("team.member.his")} placeholder={t("team.member.his")} />
        {sign ? (
          <RowView style={{ minHeight: size.hitMin }}>
            <T v="body" style={{ flex: 1 }}>
              {t("team.member.canSign")}
            </T>
            <Toggle label={t("team.member.canSign")} on={canSign} onChange={setCanSign} />
          </RowView>
        ) : (
          <T v="caption" tone="mut">
            {t("team.member.ownerOnly")}
          </T>
        )}
        {/* always there to press (DS §11 п.3, #1728): nothing changed — it just closes */}
        <SheetFooter>
          <Button label={t("team.member.save")} full onPress={dirty ? save : close} />
        </SheetFooter>
          </>
        ) : (
          // a subcontractor never signs for the company: nothing to edit here, only the access
          <T v="body">{t("team.subHint")}</T>
        )}
        {may("disable") ? (
          !sure ? (
            <Button label={t("team.disable")} icon="close" variant="ghost" full disabled={busy} onPress={() => setSure(true)} />
          ) : (
            <View testID="disable-confirm" style={{ gap: space[2] }}>
              <T v="body">{t("team.disableSure", { name: who?.name ?? "" })}</T>
              <Button label={t("team.disableYes")} icon="close" variant="secondary" full disabled={busy} onPress={() => setDisabled(true)} />
            </View>
          )
        ) : who && who.id !== store.db.me ? (
          <T v="body">{t("team.why.disable")}</T>
        ) : null}
      </View>
      )}
    </Sheet>
  );
}
