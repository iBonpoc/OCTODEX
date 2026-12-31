/**
 * The properties of NEW gutters and downspouts of one drawing (#1563 PR B, spec 33-gutters-canvas-ui «Двойное нажатие на инструмент»;
 * founder 14.11: «на таб-баре, когда нажимаю два раза на этот [желоб] или на даунспот — свойства»). On the site the person sets «here all is
 * brown 6″» once, and every new gutter of this drawing takes it; what is drawn is not changed. None set — the company's defaults (settings).
 *
 * #4996 (К1, director of shift 66): kept WITH THE MEASUREMENT (`gutter_measurements.new_defaults`, its own op `measurement.newDefaults`,
 * data.ts) — «настройка всего чертежа» (founder 20.12, #4899) on every phone, tablet and the office. Before it was kept on this phone only
 * (director №9, option Б): that key (`NEW_DEFAULTS_KEY`) is now only read once, moved into the measurement and its entry removed; the key
 * itself goes in a later PR (rule 16, step 2).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { MODULE_CHOICES, newDsAttrs, newRunAttrs, type Choices } from "../settings";
import { changeDs, changeRun, dsChosen, dsOnGutter, type DsAttrs, type RunAttrs } from "./attrs";
import { fromStored, toStored, withoutOpen } from "./undecided";

/** what one drawing sets for its new objects; a kind not set — the company's defaults */
export interface NewDefaults { run?: RunAttrs; ds?: DsAttrs }
export type DefaultsMap = Record<string, NewDefaults>;

/** a new gutter's attributes: this drawing's, else the company's — on the story drawn now */
export function runFor(ch: Choices, story: number, nd?: NewDefaults): RunAttrs {
  return nd?.run ? { ...nd.run, story } : newRunAttrs(ch, story);
}

/** a new downspout's attributes: this drawing's, else the company's */
export function dsFor(ch: Choices, nd?: NewDefaults): DsAttrs {
  return nd?.ds ?? (newDsAttrs(ch) as DsAttrs);
}

/** a row of «Новые желоба» changed: the same rules as a gutter's own row (`changeRun`: a new profile takes its size and kit, …) */
export function patchRun(ch: Choices, nd: NewDefaults, patch: Partial<RunAttrs>): NewDefaults {
  // #4419: the side is where this one hangs, not what the next ones look like; #5550: nor what comes off here and its guard — «Весь дом» gives them to a new gutter (workScope.ts)
  const { story: _s, facade: _fc, tearOff: _to, tearOffBy: _tb, guardsIn: _g, guardBy: _gb, ...rest } = patch;
  return { ...nd, run: changeRun(runFor(ch, 1, nd), rest, ch) };
}

/**
 * A row of «Новые водостоки» changed: as a downspout's own row (`changeDs`). #5314: the size and the colour picked here are noted
 * (`chosen`), even when they equal the company's — the gutter does not replace them; «Как у gutter» (`chosen: "@run"` in the patch) and,
 * for the size, another shape take the note off; a colour gone with copper or zinc takes its note along.
 */
export function patchDs(ch: Choices, nd: NewDefaults, { chosen: as, ...patch }: Partial<DsAttrs>): NewDefaults {
  const was = dsFor(ch, nd);
  const { chosen: _w, ...ds } = changeDs(was, patch, ch);
  const size = patch.size !== undefined || (dsChosen(was, "size") && ds.shape === was.shape);
  const color = as !== "@run" && (patch.color !== undefined || patch.finish !== undefined || (dsChosen(was, "color") && !(was.color && !ds.color)));
  const chosen = [...(size ? ["size"] : []), ...(color ? ["color"] : [])].join(" ");
  return { ...nd, ds: { ...ds, ...(chosen ? { chosen } : {}) } };
}

/** «Как в настройках компании»: this kind of new objects takes the company's defaults again */
export function resetKind(nd: NewDefaults, kind: "run" | "ds"): NewDefaults {
  const { [kind]: _x, ...rest } = nd;
  return rest;
}

/**
 * «Новые — так же» (#2987, founder 27.11): the window of one gutter / downspout, saved with the switch on — the next ones of this drawing are
 * drawn like it. A gutter gives everything but its story (the story the next one is drawn on is the toolbar's «Эт»); a downspout gives all its
 * attributes (not where it stands).
 */
export function likeElement(ch: Choices, nd: NewDefaults, el: { kind: "run"; attrs: RunAttrs } | { kind: "ds"; attrs: DsAttrs; /** its gutter */ run?: RunAttrs }): NewDefaults {
  if (el.kind === "run") return patchRun(ch, nd, el.attrs);
  // #4160 (code-review of the stage 0): what this one IS, not what it looks like, never goes to the next ones — an «outlet only» would
  // silently drop the pipe of every downspout drawn after it (a smaller estimate); «auto» and «Так задумано» are this one's own
  // #495 а PR-2: a rain chain too — what this one is (the next ones stay pipes; the window has no «Новые — так же» on a chain)
  // #535 (code-review): the outlet on choice is each downspout's own (the window «Для новых» has no such field — never passed on unseen)
  // #5550: whether the old one comes off is asked by the gutter it hangs on (workScope.ts `followHouse`), not by the one drawn before it
  const { outletOnly: _o, auto: _a, checkOk: _c, splashGuard: _s, chain: _ch, outlet: _ot, chosen: _n, tearOff: _to, tearOffBy: _tb, ...looks } = el.attrs; // `chosen`: an older build may have copied it onto a drawn one (#5314)
  // #4197: a splash guard is this outlet's own place
  const next = patchDs(ch, nd, looks);
  if (!next.ds) return next;
  // #5314: picked is what differs from what its gutter would give by itself (its colour, 3×4 on 6″), and what was picked for the new ones
  // before and is the same on this one; the rest the next one takes from its own gutter
  if (el.run) {
    const was = dsFor(ch, nd);
    const by = dsOnGutter({ ...looks, ...(looks.shape === "rect" ? { size: "2x3" } : {}) }, el.run, ch);
    const paint = (x: Pick<DsAttrs, "finish" | "color">) => ((x.finish ?? (x.color ? "painted" : "mill")) === "mill" ? "" : x.color);
    const size = by.size !== looks.size || (dsChosen(was, "size") && was.shape === looks.shape && was.size === looks.size);
    const color = paint(by) !== paint(looks) || (dsChosen(was, "color") && paint(was) === paint(looks));
    const own = [...(size ? ["size"] : []), ...(color ? ["color"] : [])].join(" ");
    if (own) next.ds.chosen = own; else delete next.ds.chosen;
  }
  const { along: _al2, outletOnly: _o2, auto: _a2, checkOk: _c2, splashGuard: _s2, chain: _ch2, outlet: _ot2, tearOff: _to2, tearOffBy: _tb2, ...ds } = next.ds;
  return { ...next, ds: ds as DsAttrs };
}

/** the window «Новые …» was changed: its draft differs from what the drawing uses now («Закрыть» asks first, as a gutter's own window) */
export const newDirty = (draft: NewDefaults | null, now: NewDefaults): boolean => !!draft && JSON.stringify(draft) !== JSON.stringify(now);

/** the entries of measurements that are no longer there (deleted, or never saved) go */
export function prune(map: DefaultsMap, live: ReadonlySet<string>): DefaultsMap {
  const keep = Object.entries(map).filter(([id]) => live.has(id));
  return keep.length === Object.keys(map).length ? map : Object.fromEntries(keep);
}

/** anything set (an empty entry is not kept) */
export const hasAny = (nd: NewDefaults | undefined): boolean => !!(nd && (nd.run || nd.ds));

/** one measurement's entry set (empty — removed); the same map back when nothing changes (no write) */
export function putDefaults(map: DefaultsMap, id: string, nd: NewDefaults): DefaultsMap {
  if (JSON.stringify(map[id] ?? null) === JSON.stringify(hasAny(nd) ? nd : null)) return map;
  const { [id]: _was, ...rest } = map;
  return hasAny(nd) ? { ...rest, [id]: nd } : rest;
}

/**
 * The measurement became known (opened, or a new one first saved) and its entry was read: what the screen uses now. A choice made on the
 * screen before (a new drawing, or while the read went on) is newer than the stored one — it wins and is written (code-reviewer #1563 PR B:
 * it was lost); nothing chosen — the stored one.
 */
export function adopt(local: NewDefaults, stored: NewDefaults | undefined): { nd: NewDefaults; write: boolean } {
  return hasAny(local) ? { nd: local, write: true } : { nd: stored ?? {}, write: false };
}

/**
 * #4996: the measurement became known — what the screen uses and what to write. The screen's choice (made before) wins and goes to the
 * measurement; else the measurement's own; none there — the phone's old entry (before #4996) is moved into the measurement. The phone's
 * entry goes whenever there was one (the measurement keeps it now).
 */
export function adoptKept(local: NewDefaults, kept: NewDefaults | undefined, phone: NewDefaults | undefined): { nd: NewDefaults; write: boolean; dropPhone: boolean } {
  const r = adopt(local, kept ?? phone);
  return { nd: r.nd, write: r.write || (!kept && hasAny(phone)), dropPhone: phone !== undefined };
}

/** the size the server keeps (the column's check, migration 20261220200000): a bigger one is never queued */
export const NEW_DEFAULTS_MAX_BYTES = 4096;
/** the phone's own limit, below the server's (security-check №3: the server measures jsonb's text — with spaces — a little longer) */
const PHONE_MAX_BYTES = 3500;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** what one downspout IS (never passed to the next ones, `likeElement`) — not taken from a stored choice either */
const OWN_DS = new Set(["outletOnly", "auto", "checkOk", "splashGuard", "chain", "outlet"]);
/** a value's shape: a word / number / yes-no, a list, or a group */
const shape = (x: unknown) => (Array.isArray(x) ? "list" : x === null ? "null" : typeof x === "number" ? (Number.isFinite(x) ? "number" : "bad") : typeof x);
const SCALAR = new Set(["string", "number", "boolean"]);
/**
 * security-check №2: the words of a stored choice — a field the company's new gutter / downspout has keeps only its shape there (a size
 * is a word, the elbows a group…); a field it has not — a plain value only. Anything else is left out, so a broken or foreign entry never
 * reaches every new gutter of the company (and never breaks the drawing: a group where a word is expected)
 */
function plain(o: Record<string, unknown>, like: Record<string, unknown>, drop?: ReadonlySet<string>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([k, x]) => !drop?.has(k) && (k in like ? shape(x) === shape(like[k]) || (SCALAR.has(shape(x)) && like[k] === undefined) : SCALAR.has(shape(x)))));
}
let likeRun: Record<string, unknown> | null = null;
let likeDs: Record<string, unknown> | null = null;
/** what the measurement keeps, as read (the server's column, an op's payload, the phone's old key): only `run` / `ds` objects of plain
 *  values — nothing set → undefined */
export function newDefaultsFromJson(v: unknown): NewDefaults | undefined {
  if (!isObj(v)) return undefined;
  likeRun ??= newRunAttrs(MODULE_CHOICES, 1) as unknown as Record<string, unknown>;
  likeDs ??= newDsAttrs(MODULE_CHOICES) as unknown as Record<string, unknown>;
  const run = isObj(v.run) ? plain(v.run, likeRun) : null;
  const ds = isObj(v.ds) ? plain(v.ds, likeDs, OWN_DS) : null;
  const nd: NewDefaults = { ...(run && Object.keys(run).length ? { run: run as unknown as RunAttrs } : {}), ...(ds && Object.keys(ds).length ? { ds: ds as unknown as DsAttrs } : {}) };
  return hasAny(nd) ? nd : undefined;
}
/** #5314: a choice as the measurement keeps it (what is not chosen — `TBD`, spec 89 §4) and as the screen works with it */
export const storedDefaults = (nd: NewDefaults): NewDefaults => ({ ...(nd.run ? { run: toStored(nd.run) } : {}), ...(nd.ds ? { ds: toStored(nd.ds) } : {}) });
export const workingDefaults = (nd: NewDefaults | undefined): NewDefaults | undefined => nd && { ...(nd.run ? { run: fromStored(nd.run, "run") } : {}), ...(nd.ds ? { ds: fromStored(nd.ds, "ds") } : {}) };
/** within the size the phone queues (utf-8 bytes of its JSON; below the column's) */
export const newDefaultsFit = (nd: NewDefaults): boolean => new TextEncoder().encode(JSON.stringify(nd)).length <= PHONE_MAX_BYTES;

/** #4996: the phone's old key (before the measurement kept it) — read once, moved, removed */
export const NEW_DEFAULTS_KEY = "octo.mod.gutters.newDefaults.v1";

export async function loadDefaults(): Promise<DefaultsMap> {
  try {
    const raw = await AsyncStorage.getItem(NEW_DEFAULTS_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as DefaultsMap) : {};
  } catch {
    return {};
  }
}

export const saveDefaults = (map: DefaultsMap) => AsyncStorage.setItem(NEW_DEFAULTS_KEY, JSON.stringify(map)).catch(() => {});

/**
 * Every change of the stored map goes through one queue and re-reads the map first (code-reviewer #1563 PR B): two drawing screens open (a
 * link to another measurement, two tabs on the web) never write over each other's entries with an old copy.
 */
let queue: Promise<unknown> = Promise.resolve();
function change(f: (map: DefaultsMap) => DefaultsMap): Promise<void> {
  const run = queue.then(async () => {
    const map = await loadDefaults();
    const next = f(map);
    if (next !== map) await saveDefaults(next);
  });
  queue = run.catch(() => {});
  return run;
}

/** one measurement's entry written (empty — removed) */
export const storeDefaults = (id: string, nd: NewDefaults) => change((map) => putDefaults(map, id, nd));

/** the entries of measurements that are gone dropped — only when the phone's data is loaded (`live` is then the whole list), the open one kept */
export const pruneStored = (live: ReadonlySet<string>) => change((map) => prune(map, live));

/** one measurement's entry, as stored now (after the writes queued before) */
export const readDefaults = (id: string): Promise<NewDefaults | undefined> => queue.then(() => loadDefaults()).then((map) => map[id]);
