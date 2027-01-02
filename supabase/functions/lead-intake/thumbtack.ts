/**
 * Thumbtack's own webhook (#5582, docs/market/thumbtack-leads.md): the contractor turns it on at Thumbtack (Apps → Manage webhooks) and
 * puts our address and the company's key there. Pure: an event in Thumbtack's shape {event, data} → the flat fields of the intake.
 * The names of the fields — https://api.thumbtack.com/docs/thumbtack_api_latest.json (NegotiationCreatedV4, MessageSentV4).
 */
import { field } from "./text.ts";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : "");

/** a message for public.intake_message (#5594), in Thumbtack's own names: the base reads a kept copy by the same code */
export interface Message {
  negotiationID: string;
  messageID: string;
  from: "Customer" | "Business";
  text?: string;
  sentAt?: string;
  messageOrigin?: string;
  customer?: { displayName: string };
}
/** what came, as the company's link remembers it (public.intake_signals) */
export type Signal = "message" | "review" | "other";
/** what the client said, for public.lead_request_details (#5633, spec 94 §4.1); the base checks and cuts it again */
export interface Details {
  text?: string;
  answers: { q: string; a: string }[];
  times: { start: string; end: string }[];
  booking?: { start: string; minutes: string };
  travel?: string[];
  access_code?: string;
  asked_at?: string;
  /** chargeState as it was when the event was sent; Thumbtack does not say what «Created» and «Pending» become, and sends no event about it */
  charge?: string;
  /** how many photos were sent; their links go apart (photos) — a link is signed anew at each repeat, and would make the same request another one */
  photos: number;
  /** answers that did not fit */
  cut: number;
}
export const MAX_ANSWERS = 40;
export const MAX_PHOTOS = 30; // the base takes ten and says «many»
/** null — not Thumbtack's event; lead — a new lead; message — of a request, known or not; other — a review…: taken, nothing to make of it yet; unknown — an event
 *  of a name or a shape we do not know: it may be a paid lead, so it is never taken in silence (handler.ts) */
export type Thumbtack = { kind: "lead"; fields: Obj; eventId: string; shape: string; details: Details; photos: string[] } | { kind: "message"; message: Message } | { kind: "other"; signal: Signal; type: string } | { kind: "unknown"; type: string } | null;

/** «$25.00», «$1,025.5» → whole cents as text; anything else → absent (never a guess: a lead without a price is still a lead) */
export function priceCents(v: unknown): string | undefined {
  const m = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(str(v));
  if (!m) return undefined;
  return String(Number(m[1].replace(/,/g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0")));
}

/** where the photos lie, for the log (#5633: Thumbtack does not say it anywhere, and we copy only from a place we know): the names of the hosts alone —
 *  a path or a query may name the client or open the photo. At most three; not an address of a site — «?» */
export function photoHosts(attachments: unknown): string {
  const names = list(attachments).map((a) => {
    try {
      const u = new URL(str(obj(a).url));
      return u.protocol === "https:" && /^[a-z0-9.-]{1,80}$/.test(u.hostname) ? u.hostname : "?";
    } catch {
      return "?";
    }
  });
  return [...new Set(names)].slice(0, 3).join(",") || "-";
}

export function thumbtack(body: Obj): Thumbtack {
  const event = obj(body.event);
  const type = str(event.eventType);
  if (!type) return null;
  // another service may have an event and data too, with the person beside them: its lead must not be lost here
  const has = !!body.data && typeof body.data === "object";
  const other = has && /^(Message|Review|Incentive|Order|DirectDeposit)[A-Za-z]{1,30}V\d{1,2}$/.test(type); // the names of Thumbtack's schema without a lead in them
  if (!other && !(has && /^NegotiationCreatedV\d{1,2}$/.test(type))) {
    if (str(body.phone) || str(body.email) || str(body.provider_ref)) return null;
    return { kind: "unknown", type: /^[A-Za-z][A-Za-z0-9_.]{0,39}$/.test(type) ? type : "?" }; // a name only: it goes to the log
  }
  if (/^Message(Created|Sent)V\d{1,2}$/.test(type)) {
    const m = obj(body.data);
    const ref = typeof m.negotiationID === "string" ? field(m.negotiationID, 120) : undefined; // a number would lose its last digits
    const num = typeof m.messageID === "string" ? field(m.messageID, 120) : undefined;
    // without its numbers it is nobody's: said so, never taken in silence
    if (!ref || !num || (m.from !== "Customer" && m.from !== "Business")) return { kind: "unknown", type };
    const name = field(obj(m.customer).displayName, 120); // the schema has it in the client's messages only; it comes in the company's too
    return {
      kind: "message",
      message: {
        negotiationID: ref, messageID: num, from: m.from, text: field(m.text, 4000), sentAt: field(m.sentAt, 40), messageOrigin: field(m.messageOrigin, 30),
        ...(name ? { customer: { displayName: name } } : {}),
      },
    };
  }
  if (other) return { kind: "other", signal: /^Message/.test(type) ? "message" : /^Review/.test(type) ? "review" : "other", type };
  const data = obj(body.data);
  const who = obj(data.customer);
  const ask = obj(data.request);
  const where = obj(ask.location);
  const id = typeof data.negotiationID === "string" ? data.negotiationID.trim() : ""; // a number would lose its last digits
  const answers = list(ask.details)
    .map((x) => [str(obj(x).question), str(obj(x).answer)])
    .filter(([, a]) => a)
    .map(([q, a]) => (q ? `${q.replace(/:$/, "")}${/[?!.]$/.test(q) ? "" : ":"} ${a}` : a));
  const street = [str(where.address1), str(where.address2)].filter(Boolean).join(", ");
  const photos = list(ask.attachments).length;
  const said = list(ask.details).map((x) => ({ q: field(obj(x).question, 200) ?? "", a: field(obj(x).answer, 500) ?? "" })).filter((x) => x.a);
  const booking = obj(ask.booking);
  const details: Details = {
    text: field(ask.description, 4000),
    answers: said.slice(0, MAX_ANSWERS),
    times: list(ask.proposedTimes).slice(0, 10).map((x) => ({ start: field(obj(x).start, 40) ?? "", end: field(obj(x).end, 40) ?? "" })),
    ...(field(booking.start, 40) ? { booking: { start: field(booking.start, 40)!, minutes: field(booking.duration, 6) ?? "" } } : {}),
    ...(list(ask.travelPreferences).length ? { travel: list(ask.travelPreferences).slice(0, 5).map((x) => field(x, 40) ?? "") } : {}),
    access_code: field(obj(data.business).accessCode, 20),
    asked_at: field(data.createdAt, 40),
    charge: field(data.chargeState, 20),
    photos,
    cut: Math.max(0, said.length - MAX_ANSWERS),
  };
  return {
    kind: "lead",
    eventId: id,
    fields: {
      name: [str(who.firstName), str(who.lastName)].filter(Boolean).join(" "),
      phone: str(who.phone),
      address: street,
      city: str(where.city),
      state: str(where.state),
      zip: str(where.zipCode),
      service: str(obj(ask.category).name),
      message: [str(ask.description), ...answers].filter(Boolean).join(" · "),
      provider: "thumbtack",
      provider_ref: id,
      // given back already: the price is the original one, nothing was spent. Any other state is counted: no later event would bring the spending back
      cost_cents: str(data.chargeState) === "Refunded" ? "0" : priceCents(data.leadPrice) ?? str(data.leadPrice), // not read — as it is: the base marks the lead «check»
    },
    details,
    photos: list(ask.attachments).slice(0, MAX_PHOTOS).map((x) => str(obj(x).url)).filter(Boolean),
    // for the log: what came, never a value of the client's
    shape: `phone:${str(who.phone) ? 1 : 0} street:${street ? 1 : 0} photos:${photos} hosts:${photoHosts(ask.attachments)} times:${list(ask.proposedTimes).length} booking:${ask.booking ? 1 : 0} charge:${/^[A-Za-z]{1,20}$/.test(str(data.chargeState)) ? str(data.chargeState) : "-"}`,
  };
}
