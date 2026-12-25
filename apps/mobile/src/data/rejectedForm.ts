/**
 * #5387 PR 2: what the person typed in a change the server refused, kept on its card (RejectedOp.form) by the fields of the form it was
 * typed in — a new lead and an edit of one, a new client, a new expense. The form opens with it later (PR 3).
 *
 * Not the whole op: a field is named here or it is not kept. Never kept: a signature, a tax number (a client's certificate too), a gate code.
 * A new record keeps its ids: saved again it is the same record — or, if the server has it after all, that one is opened (an insert under
 * an id already there is skipped silently, cloud/ops.ts `ins`).
 *
 * The edits of a new record that waited behind it are put into the op itself (withLaterEdits), not only on the card: a full device holds
 * the op back and the card is made from it again after a restart (refusedHandover.heldBack). Pure: test/rejectedForm.test.ts.
 */
import { leadFields, type LeadTyped } from "@/cloud/leadCols";
import type { Op } from "@/cloud/ops";
import type { CustomerPatch } from "./customerPatch";
import { mineOf, type Owner, type OwnedItem } from "./outboxOwner";
import type { DB, ExpenseCategory, ID, Person } from "./types";

type OpOf<K extends Op["k"]> = Extract<Op, { k: K }>;
type ClientTyped = Omit<CustomerPatch, "taxExemptNote"> & Pick<OpOf<"customer.create">, "address" | "city" | "language">;

export type RejectedForm =
  | { k: "lead.new"; id: ID; lead: LeadTyped }
  /** only the fields this edit sent; null — cleared */
  | { k: "lead.edit"; id: ID; lead: LeadTyped }
  | { k: "client.new"; id: ID; contactId: ID; propertyId?: ID; client: ClientTyped; people?: Person[] }
  /** its receipt's file is the card's `receiptUri`; `receiptRaw` — the original this phone has not prepared: never sent as it is (#1558) */
  | { k: "expense.new"; id: ID; expense: { jobId: ID | null; vendor: string; category: ExpenseCategory; amountCents: number; at?: string; receiptRaw?: true } };

/** what withLaterEdits puts into a refused op; no version sends such an op */
interface Later {
  client?: Omit<CustomerPatch, "taxExemptNote">;
  people?: Person[];
  receiptRaw?: true;
}
const laterOf = (op: Op): Later => (op as { later?: Later }).later ?? {};
const withLater = (op: Op, more: Later): Op => Object.assign({}, op, { later: { ...laterOf(op), ...more } });

const EDITS: ReadonlySet<keyof CustomerPatch> = new Set<keyof CustomerPatch>(["name", "phone", "email", "firstName", "lastName", "companyName", "billing", "sourceId", "taxExempt"]);
const clientEdits = (op: OpOf<"customer.update">): Later["client"] =>
  Object.fromEntries(Object.entries(op).filter(([k, v]) => EDITS.has(k as keyof CustomerPatch) && v !== undefined));
/** without what is empty: JSON drops undefined, and a new record has nothing to clear */
const filled = <T extends object>(x: T): T => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && v !== null)) as T;

export function formOf(op: Op): RejectedForm | undefined {
  switch (op.k) {
    case "lead.add":
      return { k: "lead.new", id: op.id, lead: filled({ name: op.name, phone: op.phone, address: op.address, city: op.city, sourceId: op.sourceId, message: op.message, ...leadFields(op.cols ?? {}) }) };
    case "lead.update": {
      const lead = leadFields(op.cols);
      return Object.keys(lead).length ? { k: "lead.edit", id: op.id, lead } : undefined;
    }
    case "customer.create": {
      const { client, people } = laterOf(op);
      return {
        k: "client.new", id: op.customerId, contactId: op.contactId, ...(op.propertyId ? { propertyId: op.propertyId } : {}),
        client: filled({ name: op.name, phone: op.phone, email: op.email, sourceId: op.sourceId, address: op.address, city: op.city, language: op.language, ...client }), ...(people ? { people } : {}),
      };
    }
    case "expense.add":
      return {
        k: "expense.new", id: op.id,
        expense: { jobId: op.jobId, vendor: op.vendor, category: op.category, amountCents: op.amountCents, ...(op.at ? { at: op.at } : {}), ...(laterOf(op).receiptRaw ? { receiptRaw: true as const } : {}) },
      };
    default:
      return undefined;
  }
}

/** a later refusal of the same record: an edit adds to what was kept, one with nothing typed (a call) leaves it, a new record is whole */
export function mergeForm(was: RejectedForm | undefined, now: RejectedForm | undefined): RejectedForm | undefined {
  if (!now || !was) return now ?? was;
  return was.k === "lead.edit" && now.k === "lead.edit" ? { ...now, lead: { ...was.lead, ...now.lead } } : now;
}

/** one waiting change of the refused new record, put into it; null — not one of the form's */
function withEdit(op: Op, x: Op): Op | null {
  if (op.k === "lead.add") return x.k === "lead.update" && x.id === op.id ? { ...op, cols: { ...op.cols, ...x.cols } } : null;
  if (op.k === "customer.create") {
    if (x.k === "customer.update" && x.id === op.customerId) return withLater(op, { client: { ...laterOf(op).client, ...clientEdits(x) } });
    return x.k === "customer.people" && x.id === op.customerId ? withLater(op, { people: x.people }) : null;
  }
  if (op.k === "expense.add") {
    if (x.k === "expense.update" && x.id === op.id) return { ...op, ...x.set };
    // the receipt prepared meanwhile (#1558): its file belongs to the expense
    return x.k === "file.send" && x.expenseId === op.id ? { ...op, receiptUri: x.uri } : null;
  }
  return null;
}

/**
 * The server refused a new record: its waiting edits go with it (sent, each would be refused in its turn, or lost silently: an update of a
 * row that is not there is no error), and its card tells the record as the person left it (#2009 — an expense; #5387 — a lead, a client).
 * A receipt not prepared yet is named only by the expense on the phone (`db`): taken from there, else its file has no name anywhere.
 */
export function withLaterEdits(items: readonly OwnedItem[], item: OwnedItem, who: Owner | null, db: Pick<DB, "expenses">): { item: OwnedItem; gone: OwnedItem[] } {
  let op = item.op;
  const gone: OwnedItem[] = [];
  for (const x of mineOf(items, who)) {
    const next = x.id === item.id ? null : withEdit(op, x.op);
    if (!next) continue;
    op = next;
    gone.push(x);
  }
  if (op.k === "expense.add" && op.receiptFileId && !op.receiptUri) {
    const id = op.id;
    const uri = db.expenses?.find((x) => x.id === id)?.receiptUri;
    if (uri) op = withLater({ ...op, receiptUri: uri }, { receiptRaw: true });
  }
  return { item: op === item.op ? item : { ...item, op }, gone };
}
