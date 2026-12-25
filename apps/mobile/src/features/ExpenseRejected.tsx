/**
 * #2009, #5318: on the cards «Правка расхода не сохранена» and «Правка заказа не сохранена» (StuckOps `RejectedCard`, «Разобрать») — everything the person changed in the
 * expense or had in the order, so that they can enter it again; nothing for any other refused change.
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import type { RejectedOp } from "@/data/outboxRejected";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { T } from "@/ui/primitives";
import { expenseRejectedLines } from "./expenseEdit";
import { orderRejectedLines } from "./purchaseOrders";

export function ExpenseRejected({ r }: { r: RejectedOp | undefined }) {
  const { db } = useStore();
  const { t, money, day } = useI18n();
  const id = /^\/expense\/(.+)$/.exec(r?.href ?? "")?.[1];
  const lines = r?.expenseEdit && id ? expenseRejectedLines(db, id, r.expenseEdit, t, money) : [];
  if (r?.orderEdit) lines.push(...orderRejectedLines(db.purchaseOrders?.find((o) => `/purchase-order/${o.id}` === r.href), r.orderEdit, db.suppliers, t, day));
  if (!r || !lines.length) return null;
  return (
    <View testID={`rejected-mine-${r.id}`} style={{ gap: space[1] }}>
      <T v="caption" w="semibold">
        {t(r.orderEdit ? "po.rej.mine" : "exp.rej.mine")}
      </T>
      {lines.map((l) => (
        <T key={l} v="caption" tone="mut">
          {l}
        </T>
      ))}
    </View>
  );
}
