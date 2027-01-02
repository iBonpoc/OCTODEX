import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { leadWords } from "@/features/lead/leadWords";
import { assigneesOf, canPlan, dayVisits, hiddenAssignees, keepableAssignees } from "@/features/schedule";
import { memberName } from "@/features/team";
import { isoDayKey, todayKey } from "@/features/calendar";
import { leadRemindDraft, leadReplyDraft, leadLetterSubject, leadSourceWord } from "@/features/leads";
import { copyText, openEmail, openSms } from "@/features/sendEstimate";
import { openThen } from "@/features/sendOrder";
import type { ID } from "@/data/types";
import { useI18n } from "@/i18n";
import { Button, Segmented, TextField } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { OptionRows } from "@/ui/optionRow";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Banner } from "@/ui/banner";
import { Divider, ListRow } from "@/ui/surfaces";
import { SheetFooter } from "@/ui/sheetFooter";

/** «Назначить»: everyone on a visit (wave П3a). Each person's load on the visit's day, several ticks, «Снять всех». */
export function AssignSheet({ visitId, onClose }: { visitId: ID | null; onClose: () => void }) {
  const { db, assignVisit, online, role } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  // only the office assigns (owner / admin / office ↔ director / dispatcher); sales and techs never see the sheet
  const v = canPlan([role]) ? db.visits.find((x) => x.id === visitId) : undefined;
  const [picked, setPicked] = useState<ID[]>([]);
  // only people at work stay picked: a switched-off or deleted person is not in the list and the server would refuse (S22)
  useEffect(() => setPicked(v ? keepableAssignees(assigneesOf(v), db.members) : []), [visitId]);
  const techs = db.members.filter((m) => m.roles.includes("tech") && !m.pending);
  // the day of the visit on the company's calendar (П4b)
  const day = v ? isoDayKey(v.start) : todayKey();
  const save = (ids: ID[]) => {
    if (!visitId) return;
    const undo = assignVisit(visitId, ids);
    onClose();
    const names = ids.map((id) => memberName(db, id, t) ?? "").filter(Boolean).join(", ");
    // people no longer at work were on it and are taken off now: say so (S22)
    const gone = v ? hiddenAssignees(v, db.members).filter((id) => !ids.includes(id)).map((id) => memberName(db, id, t) ?? "").filter(Boolean) : [];
    const said = online ? (ids.length ? t("toast.assigned", { name: names }) : t("toast.unassigned")) : t("offline.queued");
    toast.show(gone.length ? `${said} · ${t("acct.takenOff", { names: gone.join(", ") })}` : said, undo);
  };
  return (
    <Sheet visible={!!v} onClose={onClose} title={t("plan.assignTo")}>
      {/* several people — rows with a check, not «✓ » in the text (spec 56 §3 row 7, §9.3 №4); the load of the day under each */}
      <OptionRows<ID>
        multiple
        testID="assign-options"
        label={t("plan.assignTo")}
        items={techs.map((m) => {
          const load = dayVisits(db, m.id, day, visitId ?? undefined).length;
          return { key: m.id, title: m.name, subtitle: `${m.kind === "sub" ? `${t("plan.sub")} · ` : ""}${load ? t("plan.dayLoad", { n: load }) : t("plan.free")}` };
        })}
        value={picked}
        onChange={setPicked}
      />
      <SheetFooter>
        <ButtonPair
          main={{ label: t("plan.assignSave"), icon: "user", variant: "primary", disabled: !v, onPress: () => save(picked) }}
          second={v && assigneesOf(v).length ? { label: t("plan.unassignAll"), variant: "ghost", onPress: () => save([]) } : null}
        />
      </SheetFooter>
    </Sheet>
  );
}

/**
 * Reply to a lead with an editable template (auto-reply text from settings later); `remind` — the same window with the reminder
 * about the estimate. #5142: the phone's SMS / mail only opens — the toast says «check that it went», never «sent»; a window that did
 * not open logs nothing, and the sheet stays with the reason and «Copy the text».
 */
import { talk } from "@/features/lead/protoData";
export function ReplySheet({ leadId, onClose, remind }: { leadId: ID | null; onClose: () => void; /** the title of the estimate to remind about */ remind?: string }) {
  const { db, touchLead, markReminded, undoTogether, online } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const lead = db.leads.find((l) => l.id === leadId);
  // #3211: the draft goes to the client — in the client's language (rule 7), not the app's
  const draft = () => talk() && leadId ? "Thank you, Maria! See you Saturday at 9 AM at 1423 Oak St." : (!leadId ? "" : remind === undefined ? leadReplyDraft(db, leadId) : leadRemindDraft(db, leadId, remind));
  const [text, setText] = useState(draft);
  const [failed, setFailed] = useState(false);
  const [to, setTo] = useState<"real" | "tt">("real");
  // the sheet stays until the window opened: a second tap meanwhile must not open and log it twice
  const busy = useRef(false);
  useEffect(() => {
    setText(draft());
    setFailed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the draft of this lead, once per opening
  }, [leadId, remind]);
  const send = () => {
    if (!lead || busy.current) return;
    busy.current = true;
    const channel = lead.phone ? "sms" : "email";
    setFailed(false);
    void openThen(channel === "sms" ? openSms(lead.phone, text) : openEmail(lead.email ?? "", leadLetterSubject(db, lead.id), text),
      () => {
        busy.current = false;
        const undo = touchLead(lead.id, channel);
        const all = remind === undefined ? undo : undoTogether([undo, markReminded(lead.id)]);
        onClose();
        toast.show(online ? t("w6.msg.opened") : t("offline.queued"), all);
      },
      () => {
        busy.current = false;
        setFailed(true);
      },
    );
  };
  return (
    <Sheet visible={!!lead} onClose={onClose} title={lead ? `${remind === undefined ? t("inbox.reply") : t("lead.remind")}: ${lead.name}` : ""}>
      {lead ? (
        <View style={{ gap: space[3] }} testID="lead-reply">
          <T v="caption" tone="mut">
            {talk() ? "SMS с вашего телефона" : [leadSourceWord(db, lead.sourceId), lead.phone || lead.email].filter(Boolean).join(" · ")}
          </T>
          {talk() ? (
            <View style={{ gap: space[2] }}>
              <Segmented value={to} onChange={setTo} items={[{ key: "real", label: "(818) 555-0162" }, { key: "tt", label: "Номер Thumbtack" }]} />
              <T v="caption" tone="mut">{to === "real" ? "Это сообщение не будет видно в Thumbtack" : "Сообщение будет видно в Thumbtack"}</T>
            </View>
          ) : null}
          {leadWords(lead, db.catalog) ? (
            <T v="body" tone="mut">
              “{talk() ? "Great! 1423 Oak St, Glendale. My cell is 818-555-0162." : leadWords(lead, db.catalog)}”
            </T>
          ) : null}
          <TextField type="note" label={t("w6.msg.text")} value={text} onChangeText={setText} />
          {failed ? (
            <Banner tone="warn" testID="lead-reply-failed" title={t("w6.msg.noApp")} action={{ label: t("s5142.copy"), onPress: () => void copyText(text).then(() => toast.show(t("intake.set.copied"))) }} />
          ) : null}
          <SheetFooter>
            <View testID="lead-reply-send">
              <Button label={t("inbox.send")} icon="send" full disabled={!text.trim()} onPress={send} />
            </View>
          </SheetFooter>
        </View>
      ) : null}
    </Sheet>
  );
}

/** Re-render every 30 s so "waiting N min" timers stay live. */
export function useTick(ms = 30_000) {
  const [, set] = useState(0);
  useEffect(() => {
    const h = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(h);
  }, [ms]);
}
