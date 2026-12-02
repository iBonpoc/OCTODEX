/**
 * #1555, spec 78 §4 (PR-2): the first line of cleaning — an error becomes a record with NO text of the person or the client.
 * Only the error's name and a code (never `error.message`), stack frames «function @ path:line:column» without the address of
 * the site and without the query, and the route as a template (`/visit/[id]`, from the router's segments, never the pathname).
 * The server takes only the same white list again (migration 20261117740000_client_errors: app.client_error_message_ok,
 * app.client_error_stack, app.client_error_route) — what does not fit here does not fit there. Pure: test/errorReport.test.ts.
 */

export type ErrorKind = "js" | "render" | "outbox" | "sync";

export interface ErrorItem {
  /** whose phone session it happened in; null — before the sign-in (it goes with the first person who signs in, С6) */
  uid: string | null;
  companyId: string | null;
  kind: ErrorKind;
  /** «Name» or «Name: code · code» (a code has a digit, a dot or an underscore) */
  message: string;
  /** frames «name @ path:line[:column]», one per line, up to MAX_FRAMES */
  stack: string;
  route: string | null;
  /** how many times in this session (the buffer folds the same ones) */
  count: number;
  /** first seen, ISO (the phone's clock — only to keep the newest; the server keeps its own time) */
  at: string;
}

export const MAX_FRAMES = 15;
export const MAX_STACK = 4000;

const NAME_OK = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
/** a code: letters, digits, dots, underscores, with at least one digit, dot or underscore (23505, photo.add, PGRST116) */
const CODE_OK = /^[A-Za-z0-9_.]{1,24}$/;
const CODE_HAS = /[0-9._]/;
export const MESSAGE_OK = /^[A-Za-z][A-Za-z0-9_]{0,40}(: [A-Za-z0-9_.]*[0-9._][A-Za-z0-9_.]*( · [A-Za-z0-9_.]*[0-9._][A-Za-z0-9_.]*){0,2})?$/;

const field = (e: unknown, k: string): unknown => (e && typeof e === "object" ? (e as Record<string, unknown>)[k] : undefined);

/** a code part, or null when it is not one (a word or a name never passes) */
export function codeOf(v: unknown): string | null {
  if (typeof v === "number" && Number.isInteger(v) && v >= 0) return String(v);
  if (typeof v !== "string") return null;
  const s = v.trim();
  return CODE_OK.test(s) && CODE_HAS.test(s) ? s : null;
}

/** «Name» or «Name: code[ · code]»: the error's name (or the given one) and its code / HTTP status; never its message */
export function messageOf(e: unknown, name?: string, codes: unknown[] = []): string {
  const raw = name ?? (e instanceof Error ? e.name : typeof field(e, "name") === "string" ? String(field(e, "name")) : "Error");
  const n = NAME_OK.test(raw) ? raw : "Error";
  const parts = [...codes, field(e, "code"), field(e, "status")].map(codeOf).filter((x): x is string => !!x);
  const uniq = [...new Set(parts)].slice(0, 3);
  // the server takes up to 120 characters (app.client_error_message_ok): fewer codes rather than none
  for (let k = uniq.length; k > 0; k--) {
    const m = `${n}: ${uniq.slice(0, k).join(" · ")}`;
    if (m.length <= 120 && MESSAGE_OK.test(m)) return m;
  }
  return n;
}

/* ---------- stack frames ---------- */
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$.]{0,79}$/;
const PATH_OK = /^[A-Za-z0-9_./[\]()-]{1,160}$/;

/** the place of a frame without the site's address, the query and the fragment: `https://x.app/_expo/static/js/web/index-1.js?p=1` →
 *  `_expo/static/js/web/index-1.js`; Hermes `address at index.android.bundle` → `index.android.bundle` */
function placeOf(where: string): { path: string; line: string; col?: string } | null {
  const m = /^(.*?):(\d{1,7})(?::(\d{1,7}))?$/.exec(where.trim());
  if (!m) return null;
  const at = m[1].replace(/^address at\s+/i, "");
  // a file on the device (`/private/var/containers/Bundle/Application/<id>/GoRix.app/main.jsbundle`, `/Users/<name>/…`,
  // `file:///data/…`): only its name — the folders hold the install's id or the person's name (review of PR-2 №7)
  const local = /^(file:\/\/)?\//i.test(at) || /^[A-Za-z]:\\/.test(at);
  let p = local
    ? (at.split(/[\\/]/).pop() ?? "")
    : at.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "").replace(/^\/+/, "");
  p = p.replace(/[?#].*$/, "");
  if (!p) p = "index";
  if (p.length > 160) p = p.slice(-160);
  // a place with anything but a file path's letters (a quote, an @, a space, letters of a name) is not sent at all
  if (!PATH_OK.test(p)) return null;
  return { path: p, line: m[2], col: m[3] };
}

/** one line of a stack (V8 / Hermes «at name (place)», «at place», Safari / Firefox «name@place») → «name @ path:line:col» or null */
export function frameOf(line: string): string | null {
  const s = line.trim();
  let name = "<anonymous>";
  let where: string;
  let m = /^at\s+(?:new\s+|async\s+)?(.+?)\s+\((.+)\)$/.exec(s);
  if (m) {
    name = m[1];
    where = m[2];
  } else if ((m = /^at\s+(.+)$/.exec(s))) {
    where = m[1];
  } else if ((m = /^([^@\s]*)@(.+)$/.exec(s))) {
    name = m[1] || name;
    where = m[2];
  } else return null;
  const place = placeOf(where);
  if (!place) return null;
  const nm = name === "<anonymous>" || IDENT.test(name) ? name : "<anonymous>";
  return `${nm} @ ${place.path}:${place.line}${place.col ? `:${place.col}` : ""}`;
}

export function stackOf(e: unknown): string {
  const raw = typeof field(e, "stack") === "string" ? String(field(e, "stack")) : "";
  const frames: string[] = [];
  for (const line of raw.slice(0, 20000).split("\n")) {
    if (frames.length >= MAX_FRAMES) break;
    const f = frameOf(line);
    if (f) frames.push(f);
  }
  let out = frames.join("\n");
  while (out.length > MAX_STACK && frames.length) {
    frames.pop();
    out = frames.join("\n");
  }
  return out;
}

/** the router's segments → the route template (`["(tabs)", "visit", "[id]"]` → `/(tabs)/visit/[id]`); anything that is not a
 *  template word becomes `[id]` (a segment of the pathname may hold an id or a name) */
export function routeOf(segments: readonly string[] | null | undefined): string | null {
  if (!segments) return null;
  const out = segments
    .slice(0, 12)
    .map((s) => (/^[a-z+][a-z0-9-]{0,39}$/.test(s) && !/\d{4,}/.test(s)) || /^\[(\.\.\.)?[A-Za-z][A-Za-z0-9]{0,29}\]$/.test(s) || /^\([a-z][a-z0-9-]{0,29}\)$/.test(s) ? s : "[id]");
  return ("/" + out.join("/")).slice(0, 120);
}

/** the record of an error; never its message, never a value of the screen */
export function reportOf(
  e: unknown,
  kind: ErrorKind,
  ctx: { uid: string | null; companyId: string | null; route: string | null; name?: string; codes?: unknown[]; now?: Date },
): ErrorItem {
  return {
    uid: ctx.uid,
    companyId: ctx.companyId,
    kind,
    message: messageOf(e, ctx.name, ctx.codes ?? []),
    stack: kind === "outbox" || kind === "sync" ? "" : stackOf(e),
    route: ctx.route,
    count: 1,
    at: (ctx.now ?? new Date()).toISOString(),
  };
}

/** the same error of the same person in the same place — one record (the server folds by its own fingerprint too) */
export const sameError = (a: ErrorItem, b: ErrorItem) =>
  a.uid === b.uid && a.companyId === b.companyId && a.kind === b.kind && a.message === b.message && a.route === b.route &&
  a.stack.split("\n").slice(0, 3).map((f) => f.replace(/:\d+(:\d+)?$/, "")).join("\n") ===
    b.stack.split("\n").slice(0, 3).map((f) => f.replace(/:\d+(:\d+)?$/, "")).join("\n");

export const BUFFER_MAX = 50;

/** fold `item` into the buffer: the same one counts up, a new one goes to the end; over BUFFER_MAX the oldest leave */
export function mergeInto(buffer: readonly ErrorItem[], item: ErrorItem): ErrorItem[] {
  const i = buffer.findIndex((b) => sameError(b, item));
  if (i >= 0) return buffer.map((b, j) => (j === i ? { ...b, count: b.count + 1 } : b));
  const next = [...buffer, item];
  return next.length > BUFFER_MAX ? next.slice(next.length - BUFFER_MAX) : next;
}

/** what may go now under `uid`: its own records and those from before any sign-in; another person's never go (С17, Ж6) */
export const sendableFor = (buffer: readonly ErrorItem[], uid: string) => buffer.filter((b) => b.uid === uid || b.uid === null);
/** another person's records stay only until they sign in again on this phone — never sent under someone else */
export const othersOf = (buffer: readonly ErrorItem[], uid: string) => buffer.filter((b) => b.uid !== uid && b.uid !== null);

export interface Device {
  appVersion: string;
  build: number;
  platform: string;
  os: string;
}

/** the body of report_client_errors: up to 20 records */
export const BATCH_MAX = 20;
export function bodyOf(items: readonly ErrorItem[], d: Device) {
  return items.slice(0, BATCH_MAX).map((b) => ({
    kind: b.kind,
    message: b.message,
    stack: b.stack || undefined,
    route: b.route ?? undefined,
    company_id: b.companyId ?? undefined,
    app_version: d.appVersion,
    build: d.build,
    platform: d.platform,
    os: d.os,
  }));
}

/** a JSON read of the buffer that is anything but a list of records starts over (a non-strict key, spec 78 §4) */
export function parseBuffer(raw: string | null): ErrorItem[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter(
        (x): x is ErrorItem =>
          !!x && typeof x === "object" && ["js", "render", "outbox", "sync"].includes((x as ErrorItem).kind) &&
          typeof (x as ErrorItem).message === "string" && typeof (x as ErrorItem).stack === "string",
      )
      .slice(-BUFFER_MAX);
  } catch {
    return [];
  }
}
