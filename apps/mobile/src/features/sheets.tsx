import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { assigneesOf, canPlan, dayVisits, hiddenAssignees, keepableAssignees } from "@/features/schedule";
import { memberName } from "@/features/team";
import { isoDayKey, todayKey } from "@/features/calendar";
import { leadReplyDraft, sourceName } from "@/features/leads";
import { smsWithBody } from "@/features/sms";
import type { ID } from "@/data/types";
import { useI18n } from "@/i18n";
import { Button, TextField } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { OptionRows } from "@/ui/optionRow";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Divider, ListRow } from "@/ui/surfaces";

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
      {/* several people — the circle-with-a-check on the left (DS §9в.1, #2527); said from the first frame (review #3710) */}
      <T v="caption" tone="mut">
        {t("ui.people.many")}
      </T>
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
      <ButtonPair
        main={{ label: t("plan.assignSave"), icon: "user", variant: "primary", disabled: !v, onPress: () => save(picked) }}
        second={v && assigneesOf(v).length ? { label: t("plan.unassignAll"), variant: "ghost", onPress: () => save([]) } : null}
      />
    </Sheet>
  );
}

/** Reply to a lead with an editable template (auto-reply text from settings later). */
export function ReplySheet({ leadId, onClose }: { leadId: ID | null; onClose: () => void }) {
  const { db, touchLead, online } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const lead = db.leads.find((l) => l.id === leadId);
  // #3211: the draft goes to the client — in the client's language (rule 7), not the app's
  const [text, setText] = useState(() => (leadId ? leadReplyDraft(db, leadId) : ""));
  useEffect(() => setText(leadId ? leadReplyDraft(db, leadId) : ""), [leadId]);
  return (
    <Sheet visible={!!lead} onClose={onClose} title={lead ? `${t("inbox.reply")}: ${lead.name}` : ""}>
      {lead ? (
        <View style={{ gap: space[3] }}>
          <T v="caption" tone="mut">
            {sourceName(db, lead.sourceId)} · {lead.phone}
          </T>
          <T v="body" tone="mut">
            “{lead.message}”
          </T>
          <TextField type="note" value={text} onChangeText={setText} />
          <Button
            label={t("inbox.send")}
            icon="send"
            full
            disabled={!text.trim()}
            onPress={() => {
              // opens Messages with the text; the history gets "SMS" and the reply timer stops
              Linking.openURL(smsWithBody(lead.phone, text)).catch(() => {});
              const undo = touchLead(lead.id, "sms");
              onClose();
              toast.show(online ? t("toast.replied", { name: lead.name }) : t("offline.queued"), undo);
            }}
          />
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
