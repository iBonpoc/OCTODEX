import type { ID } from "@/data/types";
import type { RejectedOp } from "@/data/outboxRejected";

/**
 * #5386: the payment recorded in the open sheet is gone from the data — did the server refuse it for good? Its card «Не записано на
 * сервере» tells: a NEW one (not there when it was recorded), of this invoice (the sales' deposit — of its estimate), of the same sum.
 * Gone without such a card — taken back or given back elsewhere: never «запишите заново» then. Pure — test/paySheetUndo.test.ts.
 */
export const paymentRefused = (
  ops: readonly Pick<RejectedOp, "id" | "kind" | "href" | "amountCents">[],
  p: { before: ReadonlySet<string>; invoiceId: ID; estimateId?: ID; amountCents: number },
): boolean =>
  ops.some(
    (r) =>
      !p.before.has(r.id) &&
      r.amountCents === p.amountCents &&
      ((r.kind === "payment.record" && r.href === `/invoice/${p.invoiceId}`) || (r.kind === "estimate.deposit" && !!p.estimateId && r.href === `/estimate/${p.estimateId}`)),
  );
