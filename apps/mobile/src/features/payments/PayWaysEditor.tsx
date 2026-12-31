/**
 * #4858 PR3б-1 (этап 0 — 7890215112): «Способы оплаты» in the company settings — one framed list (settings, rule 12): a row is the
 * way and where to send the money; «⋯» — Изменить · Выше · Ниже · Выключить / Включить · Удалить (rule 5); «＋ Добавить
 * способ» opens a sheet; «Удалить» asks first (the list is the screen's draft — the store's «Вернуть» is not for it). Order = the order the client sees them (invoice, SMS, the pay page). No dragging (no such part in src/ui,
 * rule 29) — «Выше / Ниже». The list is the screen's draft: «Сохранить» of the screen writes it (with the old Zelle / check fields
 * as its mirror, payWays.ts).
 */
import { useRef, useState, type ComponentRef } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import type { PayWay, PayWayKind } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { Button, TextField } from "@/ui/controls";
import { SelectField } from "@/ui/selectField";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Menu, Sheet } from "@/ui/overlays";
import { useConfirm } from "@/ui/confirmDialog";
import { HelpTitle } from "@/features/CompanyMarkupField";
import type { ScreenHelp } from "@/features/help/helpRegistry";
import {
  PAY_HANDLE_MAX,
  PAY_KIND_LABEL,
  PAY_LABEL_MAX,
  PAY_WAY_KINDS,
  PAY_WAYS_MAX,
  movePayWay,
  firstFreeKind,
  newPayWayId,
  payWayName,
  payWayReady,
  removePayWay,
  savePayWay,
  togglePayWay,
} from "@/features/payments/payWays";
import { SheetFooter } from "@/ui/sheetFooter";

/** what the handle field asks for, by the way */
const HANDLE_HINT: Record<PayWayKind, DictKey> = {
  zelle: "pw.handle.zelle",
  venmo: "pw.handle.venmo",
  cash_app: "pw.handle.cash_app",
  paypal: "pw.handle.paypal",
  check: "pw.handle.check",
  other: "pw.handle.other",
};
type Act = "edit" | "up" | "down" | "toggle" | "remove";

export function PayWaysEditor({ ways, onChange, readOnly, help }: { ways: PayWay[]; onChange: (ways: PayWay[]) => void; readOnly?: boolean; /** the list's «?» (#4987) */ help?: ScreenHelp }) {
  const { t } = useI18n();
  const [dialog, ask] = useConfirm();
  const [edit, setEdit] = useState<PayWay | null>(null);
  const [moreAt, setMoreAt] = useState<{ id: string; box: { x: number; y: number; w: number; h: number } } | null>(null);
  // the row the menu is for: the menu answers after it closed (its own animation) — a ref, not the state cleared on close
  const menuFor = useRef<string | null>(null);
  const rows = useRef<Record<string, ComponentRef<typeof View> | null>>({});
  const isNew = !!edit && !ways.some((w) => w.id === edit.id);
  // crm-review: a typed handle or name is not lost by «✕» or a swipe without a question (the sheet asks)
  const was = edit ? ways.find((w) => w.id === edit.id) : undefined;
  const typed = !!edit && ((edit.handle ?? "") !== (was?.handle ?? "") || (edit.label ?? "") !== (was?.label ?? "") || (!!was && edit.kind !== was.kind));
  const handleOf = (w: PayWay) => (w.kind === "check" && w.handle ? t("pw.checkTo", { name: w.handle }) : w.handle ?? "");

  const act = (id: string, k: Act) => {
    const w = ways.find((x) => x.id === id);
    if (!w) return;
    if (k === "edit") return setEdit(w);
    if (k === "up" || k === "down") return onChange(movePayWay(ways, id, k === "up" ? -1 : 1));
    if (k === "toggle") return onChange(togglePayWay(ways, id));
    // the list is the screen's draft (the store's «Вернуть» is not for it): the question first (rule 5), as a template's «Удалить …?»
    void ask({
      title: t("pw.removeAsk", { name: payWayName(w, t) }),
      text: t("pw.removeText"),
      actions: [
        { key: "cancel", label: t("common.cancel"), tone: "cancel", testID: "pw-remove-cancel" },
        { key: "go", label: t("pw.remove"), tone: "danger", testID: "pw-remove-go" },
      ],
      testID: "pw-remove-ask",
    }).then((k) => {
      if (k === "go") onChange(removePayWay(ways, id));
    });
  };

  const at = ways.findIndex((w) => w.id === moreAt?.id);
  const shown = at >= 0 ? ways[at] : undefined;
  return (
    <View style={{ gap: space[3] }} testID="pw-editor">
      {dialog}
      {/* #4987 (founder «?» везде; design review): «Способы оплаты» with its own «?» — the list's title moves into the row with it */}
      {help ? <HelpTitle title={t("pw.title")} help={help} testID="pw-help" /> : null}
      {/* design-review: the state first, the handle after — a long handle is cut, never «выключен» */}
      {ways.length ? (
        <ListGroup title={help ? undefined : t("pw.title")} testID="pw-list">
          {ways.map((w, i) => (
            <View key={w.id} ref={(r) => { rows.current[w.id] = r; }} collapsable={false} testID={`pw-row-${w.id}`}>
              <GroupRow
                title={payWayName(w, t)}
                subtitle={[w.on ? "" : t("pw.off"), handleOf(w)].filter(Boolean).join(" · ")}
                lead={{ icon: w.kind === "check" ? "invoice" : w.kind === "other" ? "money" : "wallet" }}
                onPress={readOnly ? undefined : () => setEdit(w)}
                actions={
                  readOnly
                    ? []
                    : [
                        {
                          icon: "more",
                          a11y: t("pw.more", { name: payWayName(w, t) }),
                          testID: `pw-more-${i}`,
                          onPress: () => {
                            menuFor.current = w.id;
                            rows.current[w.id]?.measureInWindow((x: number, y: number, wd: number, h: number) => setMoreAt({ id: w.id, box: { x, y, w: wd, h } }));
                          },
                        },
                      ]
                }
                testID={`pw-way-${i}`}
              />
            </View>
          ))}
        </ListGroup>
      ) : (
        // none: a row in the same frame (DS «строкой», rule 33 — the way to fix it is the button right under it)
        <ListGroup title={help ? undefined : t("pw.title")} testID="pw-empty">
          <GroupRow title={t("pw.emptyTitle")} subtitle={t("pw.empty")} subtitleLines={2} lead={{ icon: "wallet" }} />
        </ListGroup>
      )}
      {readOnly || ways.length >= PAY_WAYS_MAX ? null : (
        <View testID="pw-add">
          <Button label={t("pw.add")} icon="plus" variant="secondary" full onPress={() => {
            const kind = firstFreeKind(ways);
            setEdit({ id: newPayWayId(ways, kind), kind, on: true });
          }} />
        </View>
      )}

      <Menu<Act>
        visible={!!shown}
        anchor={moreAt?.box ?? null}
        items={
          shown
            ? [
                { key: "edit", label: t("pw.edit"), icon: "pencil", testID: "pw-menu-edit" },
                ...(at > 0 ? [{ key: "up" as const, label: t("pw.up"), icon: "chevronUp" as const, testID: "pw-menu-up" }] : []),
                ...(at < ways.length - 1 ? [{ key: "down" as const, label: t("pw.down"), icon: "chevronDown" as const, testID: "pw-menu-down" }] : []),
                { key: "toggle", label: shown.on ? t("pw.disable") : t("pw.enable"), icon: shown.on ? "eyeOff" : "eye", testID: "pw-menu-toggle" },
                { key: "remove", label: t("pw.remove"), icon: "trash", destructive: true, ownAsk: true, testID: "pw-menu-remove" },
              ]
            : []
        }
        onSelect={(k) => {
          const id = menuFor.current;
          setMoreAt(null);
          if (id) act(id, k);
        }}
        onClose={() => setMoreAt(null)}
      />

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={isNew ? t("pw.addTitle") : t("pw.editTitle")} dirty={typed} onSave={() => (edit && payWayReady(edit) ? (onChange(savePayWay(ways, edit)), setEdit(null)) : undefined)}>
        {edit ? (
          <View style={{ gap: space[3] }} testID="pw-sheet">
            <SelectField<PayWayKind>
              testID="pw-kind"
              label={t("pw.kind")}
              value={edit.kind}
              items={PAY_WAY_KINDS.map((k) => ({ key: k, label: t(PAY_KIND_LABEL[k]) }))}
              onChange={(kind) => setEdit({ ...edit, kind, id: isNew ? newPayWayId(ways, kind) : edit.id })}
            />
            {edit.kind === "other" ? (
              <View testID="pw-label">
                <TextField type="title" float required label={t("pw.label")} value={edit.label ?? ""} onChangeText={(label) => setEdit({ ...edit, label: label.slice(0, PAY_LABEL_MAX) })} />
              </View>
            ) : null}
            <View testID="pw-handle">
              <TextField type={edit.kind === "paypal" ? "email" : edit.kind === "check" ? "company" : "text"} float required label={t(HANDLE_HINT[edit.kind])} value={edit.handle ?? ""} onChangeText={(handle) => setEdit({ ...edit, handle: handle.slice(0, PAY_HANDLE_MAX) })} />
            </View>
            <SheetFooter>
              <View testID="pw-save">
                <Button
                  label={t("pw.done")}
                 
                  full
                  disabled={!payWayReady(edit)}
                  onPress={() => {
                    onChange(savePayWay(ways, edit));
                    setEdit(null);
                  }}
                />
              </View>
            </SheetFooter>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
