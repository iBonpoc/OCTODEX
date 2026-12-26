/**
 * Sections of an estimate option (DS §8.5, spec 2026-11-12-estimate-editor Р4–Р5): the pure part — what the list shows, and
 * the changes (add, rename, delete, lay out by kind, move). The stored shape is the engine's: `option.sections` (the order of
 * the array is the order shown; one level of subsections via `parentId`) and `line.sectionId`. A line whose section is not
 * there (an older phone's clone, past the limit) is «без раздела». Money never depends on any of this.
 */
import { SECTIONS_MAX, countedSections, type CustomLine, type CustomOption, type EstimateSection, type LineGroup } from "@octo/estimating-engine";
import { cleanSectionTitle, uid } from "./estimateDoc";

export const KIND_ORDER: LineGroup[] = ["material", "labor", "service"];

const isModule = (s: EstimateSection) => s.kind === "module";
const isKind = (s: EstimateSection) => !!s.kind && s.kind !== "module" && !s.title;

/* ---------------------------------- what the list shows ---------------------------------- */

export type ViewRow =
  | { type: "section"; section: EstimateSection; depth: 0 | 1; lineCount: number; collapsed: boolean }
  | { type: "line"; line: CustomLine; depth: 0 | 1 }
  /** the heading over lines that belong to no section (shown when there are sections) */
  | { type: "unsectioned"; lineCount: number }
  /** #4590 (founder 17.12, #4588 п.1 «Б»): the quiet «＋ Позиция · Каталог» at the end of a group's own lines — it adds right there
   *  (`sectionId` — the section; none — «без раздела» or a list with no sections). Never carried; a drop before it — the group's end */
  | { type: "add"; sectionId?: string; depth: 0 | 1 }
  /** #5381: «Материалы $…» / «Работа $…» inside a section of the drawing — a view only, the data keeps its order */
  | { type: "kind"; sectionId: string; group: LineGroup; lines: CustomLine[]; depth: 0 | 1 };

/**
 * The rows in the order they stand: each top section (its own lines, then its subsections, each with theirs), then
 * «без раздела». A collapsed section keeps its heading and hides its lines and subsections. One pass over the lines.
 */
export function viewRows(o: Pick<CustomOption, "lines" | "sections">, collapsed: ReadonlySet<string> = new Set(), withAdds = false, byKind = false): ViewRow[] {
  // #4590: the «＋» rows only once there is a line — the empty estimate has its four buttons (one way to add, one place)
  const adds = withAdds && o.lines.length > 0;
  const counted = countedSections(o);
  if (counted.length === 0) {
    const rows: ViewRow[] = o.lines.map((line) => ({ type: "line", line, depth: 0 }));
    return adds && rows.length ? [...rows, { type: "add", depth: 0 }] : rows;
  }
  const known = new Set(counted.map((s) => s.id));
  const byS = new Map<string, CustomLine[]>();
  const loose: CustomLine[] = [];
  for (const l of o.lines) {
    if (l.sectionId && known.has(l.sectionId)) {
      const a = byS.get(l.sectionId);
      if (a) a.push(l);
      else byS.set(l.sectionId, [l]);
    } else loose.push(l);
  }
  const subsOf = new Map<string, EstimateSection[]>();
  for (const s of counted) if (s.parentId) subsOf.set(s.parentId, [...(subsOf.get(s.parentId) ?? []), s]);
  const count = (s: EstimateSection): number => (byS.get(s.id)?.length ?? 0) + (subsOf.get(s.id) ?? []).reduce((n, x) => n + count(x), 0);
  const rows: ViewRow[] = [];
  const emit = (s: EstimateSection, depth: 0 | 1) => {
    const closed = collapsed.has(s.id);
    rows.push({ type: "section", section: s, depth, lineCount: count(s), collapsed: closed });
    if (closed) return;
    const own = byS.get(s.id) ?? [];
    // #5381 (the founder: «не разделено на работы, на материалы»): a drawing's section of two kinds or more is shown kind by kind
    const kinds = byKind && isModule(s) ? KIND_ORDER.map((group) => ({ group, lines: own.filter((l) => l.group === group) })).filter((k) => k.lines.length) : [];
    if (kinds.length > 1)
      for (const k of kinds) {
        rows.push({ type: "kind", sectionId: s.id, group: k.group, lines: k.lines, depth });
        for (const l of k.lines) rows.push({ type: "line", line: l, depth });
      }
    else for (const l of own) rows.push({ type: "line", line: l, depth });
    // a module's section (the measurement leads its lines) takes no line by hand — as its «⋯» has no «Добавить позицию сюда»
    if (adds && !isModule(s)) rows.push({ type: "add", sectionId: s.id, depth });
    for (const sub of subsOf.get(s.id) ?? []) emit(sub, 1);
  };
  for (const s of counted) if (!s.parentId) emit(s, 0);
  if (loose.length) {
    rows.push({ type: "unsectioned", lineCount: loose.length });
    for (const l of loose) rows.push({ type: "line", line: l, depth: 0 });
    if (adds) rows.push({ type: "add", depth: 0 });
  }
  // no group takes a line by hand (a module's lines only, every section folded): «＋ Позиция · Каталог» at the list's end, «без раздела»
  // — never a list with no way to add a line (code + CRM review of #4590)
  if (adds && !rows.some((r) => r.type === "add")) rows.push({ type: "add", depth: 0 });
  return rows;
}

/**
 * #4590 (DS §8.2а): where the capsule's «＋» adds — the group worked in last, while it still shows its «＋» row; else the last «＋» row
 * of the list (its group). `undefined` — «без раздела» / a list with no sections.
 */
export function addTarget(rows: readonly ViewRow[], last: string | undefined): string | undefined {
  const ids = rows.filter((r): r is Extract<ViewRow, { type: "add" }> => r.type === "add").map((r) => r.sectionId);
  return ids.includes(last) ? last : ids[ids.length - 1];
}

/** #4590 PR-2: a new line right after `id` (Enter in its price); `id` gone meanwhile (a blank row settled away) — in its place
 *  (`was` — where it stood), else at the end (code review: not jumping to the group's end) */
export function insertAfter<L extends { id: string }>(lines: readonly L[], id: string, l: L, was = -1): L[] {
  const at = lines.findIndex((x) => x.id === id);
  if (at >= 0) return [...lines.slice(0, at + 1), l, ...lines.slice(at + 1)];
  return was >= 0 && was <= lines.length ? [...lines.slice(0, was), l, ...lines.slice(was)] : [...lines, l];
}

/* ---------------------------------- changes ---------------------------------- */

export type Opt = Pick<CustomOption, "lines" | "sections"> & Partial<CustomOption>;
const withSections = <T extends Opt>(o: T, sections: EstimateSection[], lines: CustomLine[] = o.lines): T => ({ ...o, lines, sections });

/** a section may be added while the option has fewer than SECTIONS_MAX counted ones */
export const canAddSection = (o: Opt): boolean => countedSections(o).length < SECTIONS_MAX;


/**
 * #2422 (founder 23.11; audit MAP §6): what is folded while a section is in the hand (`held`) — every section, so the place to drop it
 * is found on a short list of titles; the held section's parents stay open (a sub-section must not vanish with its parent). The
 * person's own folding (`own`) is not changed: nothing held — it as it is; on the drop the list is as before.
 */
export function foldForDrag(o: Pick<CustomOption, "sections">, own: readonly string[], held: string | null): Set<string> {
  if (!held) return new Set(own);
  const all = o.sections ?? [];
  const parents = new Set<string>();
  for (let at = all.find((x) => x.id === held)?.parentId; at && !parents.has(at); at = all.find((x) => x.id === at)?.parentId) parents.add(at);
  return new Set(all.map((x) => x.id).filter((id) => !parents.has(id)));
}
/** «＋ Раздел» (a top one, at the end) or «Добавить подраздел» (under a top section that is not a module's, one level only) */
export function addSection<T extends Opt>(o: T, opts: { parentId?: string; title?: string; kind?: LineGroup } = {}, newId: () => string = uid): { option: T; id: string } | null {
  if (!canAddSection(o)) return null;
  const all = o.sections ?? [];
  if (opts.parentId) {
    const parent = all.find((s) => s.id === opts.parentId);
    if (!parent || parent.parentId || isModule(parent)) return null;
  }
  const id = newId();
  const title = opts.title === undefined ? undefined : cleanSectionTitle(opts.title);
  const s: EstimateSection = { id, ...(title ? { title } : {}), ...(opts.kind && !title ? { kind: opts.kind } : {}), ...(opts.parentId ? { parentId: opts.parentId } : {}) };
  // a subsection stands after its parent's last child (the order of the array is the order shown)
  let at = all.length;
  if (opts.parentId) {
    const last = Math.max(all.findIndex((x) => x.id === opts.parentId), ...all.map((x, i) => (x.parentId === opts.parentId ? i : -1)));
    at = last + 1;
  }
  return { option: withSections(o, [...all.slice(0, at), s, ...all.slice(at)]), id };
}

/** «Переименовать»: the section's own title is kept and its `kind` goes; an empty title leaves it as it was */
export function renameSection<T extends Opt>(o: T, id: string, title: string): T {
  const clean = cleanSectionTitle(title);
  if (!clean) return o;
  return withSections(
    o,
    (o.sections ?? []).map((s) => {
      if (s.id !== id) return s;
      const { kind: _k, ...rest } = s;
      // a module's section keeps its kind and module (the measurement leads it); only the title is the person's
      return isModule(s) ? { ...s, title: clean } : { ...rest, title: clean };
    }),
  );
}

/** the lines of «Без раздела» a person may put into a section of their own (a module's lines stay where the drawing put them) */
export function looseOwnLines(o: Pick<CustomOption, "lines" | "sections">): CustomLine[] {
  const known = new Set(countedSections(o).map((s) => s.id));
  return o.lines.filter((l) => !l.source && !(l.sectionId && known.has(l.sectionId)));
}

/**
 * #5146 А13 «Назвать раздел»: «Без раздела» becomes a section of the person's own with this title, its lines in it. An empty title,
 * no such line or the limit of sections — nothing changes.
 */
export function nameLoose<T extends Opt>(o: T, title: string, newId: () => string = uid): T {
  const loose = new Set(looseOwnLines(o).map((l) => l.id));
  if (!cleanSectionTitle(title) || !loose.size) return o;
  const made = addSection(o, { title }, newId);
  if (!made) return o;
  return { ...made.option, lines: made.option.lines.map((l) => (loose.has(l.id) ? { ...l, sectionId: made.id } : l)) };
}

/**
 * «Удалить раздел»: nothing is lost. Its lines go one level up (a subsection's — to its section, a top section's — to «без
 * раздела»); its subsections become top sections with their lines.
 */
export function deleteSection<T extends Opt>(o: T, id: string): T {
  const all = o.sections ?? [];
  const gone = all.find((s) => s.id === id);
  if (!gone) return o;
  const up = gone.parentId;
  const sections = all.filter((s) => s.id !== id).map((s) => (s.parentId === id ? (({ parentId: _p, ...rest }) => rest)(s) : s));
  const lines = o.lines.map((l) => {
    if (l.sectionId !== id) return l;
    const { sectionId: _s, ...rest } = l;
    return up ? { ...rest, sectionId: up } : rest;
  });
  return withSections(o, sections, lines);
}

/**
 * «Вернуть» of a layout change (delete a section, «Разложить по видам») takes back THAT change only, never the whole
 * document (#1227, #1231, #1241): the function is built from the option before and after the change, and later applied to
 * whatever the option is by then. It puts a section that went back (after its old neighbour), gives a subsection its
 * parent again if nobody has moved it since, sends a line back to the section it left if it still stands where the change
 * put it, and removes a section the change made only if nothing stands in it now. What the person added or moved
 * meanwhile stays as it is.
 */
export function layoutUndo(before: Opt, after: Opt): <T extends Opt>(o: T) => T {
  const b = before.sections ?? [];
  const a = after.sections ?? [];
  const inAfter = new Set(a.map((x) => x.id));
  const inBefore = new Set(b.map((x) => x.id));
  const gone = b.map((sec, i) => ({ sec, prev: i > 0 ? b[i - 1]!.id : undefined })).filter((x) => !inAfter.has(x.sec.id));
  const created = a.filter((x) => !inBefore.has(x.id)).map((x) => x.id);
  const parentWas = new Map<string, { was?: string; now?: string }>();
  for (const sec of a) {
    const old = b.find((x) => x.id === sec.id);
    if (old && (old.parentId ?? undefined) !== (sec.parentId ?? undefined)) parentWas.set(sec.id, { was: old.parentId, now: sec.parentId });
  }
  const afterOf = new Map(after.lines.map((l) => [l.id, l.sectionId] as const));
  const moves = before.lines.filter((l) => afterOf.has(l.id) && (afterOf.get(l.id) ?? undefined) !== (l.sectionId ?? undefined)).map((l) => ({ id: l.id, from: l.sectionId, to: afterOf.get(l.id) }));
  return <T extends Opt>(o: T): T => {
    let sections = [...(o.sections ?? [])];
    // sections that went come back after the neighbour they stood after (or at the start)
    for (const g of gone) {
      if (sections.some((x) => x.id === g.sec.id)) continue;
      const at = g.prev ? sections.findIndex((x) => x.id === g.prev) : -1;
      sections = [...sections.slice(0, at + 1), g.sec, ...sections.slice(at + 1)];
    }
    // a subsection that became a top section gets its parent back, if nobody moved it since and the parent is there
    sections = sections.map((x) => {
      const w = parentWas.get(x.id);
      if (!w || (x.parentId ?? undefined) !== (w.now ?? undefined)) return x;
      if (w.was && !sections.some((y) => y.id === w.was)) return x;
      const { parentId: _p, ...rest } = x;
      return w.was ? { ...rest, parentId: w.was } : rest;
    });
    const moved = new Map(moves.map((m) => [m.id, m] as const));
    const lines: CustomLine[] = o.lines.map((l) => {
      const m = moved.get(l.id);
      if (!m || (l.sectionId ?? undefined) !== (m.to ?? undefined)) return l;
      if (m.from && !sections.some((x) => x.id === m.from)) return l;
      const { sectionId: _s, ...rest } = l;
      return m.from ? { ...rest, sectionId: m.from } : rest;
    });
    // a section the change made goes if it is empty now (no line, no subsection)
    for (const id of created) {
      if (lines.some((l) => l.sectionId === id) || sections.some((x) => x.parentId === id)) continue;
      sections = sections.filter((x) => x.id !== id);
    }
    const { sections: _old, ...rest } = o;
    return { ...(rest as T), lines, ...(sections.length || before.sections ? { sections } : {}) } as T;
  };
}

/**
 * «Разложить по видам»: lines with no section go into sections «Материалы», «Работа», «Услуги» (in that order, the first
 * ones the option already has are reused); lines of a person's own top section go into its subsections by kind. The order of
 * the lines among themselves stays; empty sections of a kind go, a person's own never; the second run changes nothing.
 * A module's lines stay where they are (the measurement leads them). Null — nothing to do or the limit stops it.
 */
export function layoutByKind<T extends Opt>(o: T, newId: () => string = uid): T | null {
  let sections = [...(o.sections ?? [])];
  const room = () => SECTIONS_MAX - countedSections({ sections }).length;
  const lines = o.lines.map((l) => ({ ...l }));
  const known = new Set(countedSections(o).map((s) => s.id));
  const ensure = (kind: LineGroup, parentId?: string): string | null => {
    const have = sections.find((s) => isKind(s) && s.kind === kind && (s.parentId ?? undefined) === parentId);
    if (have) return have.id;
    if (room() <= 0) return null;
    const s: EstimateSection = { id: newId(), kind, ...(parentId ? { parentId } : {}) };
    if (parentId) {
      const last = Math.max(sections.findIndex((x) => x.id === parentId), ...sections.map((x, i) => (x.parentId === parentId ? i : -1)));
      sections = [...sections.slice(0, last + 1), s, ...sections.slice(last + 1)];
    } else sections = [...sections, s];
    return s.id;
  };
  let changed = false;
  // 1. lines of no section → kind sections (a stable pass per kind keeps the order of the kinds)
  for (const kind of KIND_ORDER) {
    for (const l of lines) {
      if (l.source || l.group !== kind || (l.sectionId && known.has(l.sectionId))) continue;
      const id = ensure(kind);
      if (!id) return changed ? finish() : null;
      l.sectionId = id;
      changed = true;
    }
  }
  // 2. lines that stand directly in a person's own top section → its subsections by kind
  const own = sections.filter((s) => !s.parentId && !isModule(s) && !isKind(s) && s.title);
  for (const top of own) {
    for (const kind of KIND_ORDER) {
      for (const l of lines) {
        if (l.sectionId !== top.id || l.source || l.group !== kind) continue;
        const id = ensure(kind, top.id);
        if (!id) return changed ? finish() : null;
        l.sectionId = id;
        changed = true;
      }
    }
  }
  return changed ? finish() : null;

  function finish(): T {
    // the sections of a kind that hold nothing go (their own subsections' lines count); a person's own never
    const used = new Set(lines.map((l) => l.sectionId).filter((x): x is string => !!x));
    let keep = sections.filter((s) => !(isKind(s) && !used.has(s.id) && !sections.some((c) => c.parentId === s.id && used.has(c.id))));
    keep = keep.filter((s) => !(isKind(s) && s.parentId && !used.has(s.id)));
    // the kind sections stand in the order of the kinds among each other (new ones were added in that order)
    return withSections(o, keep, lines);
  }
}

/* ---------------------------------- moving ---------------------------------- */

export type MoveFail = "module" | "moduleLine" | "missing" | "self";

/**
 * Move a line to a section (none = «без раздела»), before the line `beforeId` (which stands in that section) or at the end of
 * it. A module's section takes nobody in by hand; a module's line (#4839) is moved by hand only INSIDE its own section — its place among
 * the section's lines is the person's (the drawing's «Обновить» keeps it), another section is the drawing's.
 */
export function moveLine<T extends Opt>(o: T, lineId: string, to: { sectionId?: string; beforeId?: string; /** #5381: right after that line (the end of a kind's group) */ afterId?: string }): { ok: true; option: T } | { ok: false; reason: MoveFail } {
  const line = o.lines.find((l) => l.id === lineId);
  if (!line) return { ok: false, reason: "missing" };
  // a module's line stays in its own section (the same place in the list — none to none); no other
  if (line.source && (to.sectionId ?? undefined) !== (line.sectionId ?? undefined)) return { ok: false, reason: "moduleLine" };
  if (to.sectionId && !line.source) {
    const target = countedSections(o).find((s) => s.id === to.sectionId);
    if (!target) return { ok: false, reason: "missing" };
    if (isModule(target)) return { ok: false, reason: "module" };
  }
  if (to.beforeId === lineId) return { ok: false, reason: "self" };
  const { sectionId: _s, ...rest } = line;
  const moved: CustomLine = to.sectionId ? { ...rest, sectionId: to.sectionId } : rest;
  const others = o.lines.filter((l) => l.id !== lineId);
  let at = to.beforeId ? others.findIndex((l) => l.id === to.beforeId) : -1;
  if (at < 0 && to.afterId) {
    const k = others.findIndex((l) => l.id === to.afterId);
    if (k >= 0) at = k + 1;
  }
  if (at < 0) {
    // the end of that section: right after its last line; an empty section — the end of the list
    let last = -1;
    others.forEach((l, i) => {
      if ((l.sectionId ?? undefined) === to.sectionId) last = i;
    });
    at = last < 0 ? others.length : last + 1;
  }
  return { ok: true, option: { ...o, lines: [...others.slice(0, at), moved, ...others.slice(at)] } };
}

/** «Переместить выше / ниже»: swap with the neighbour in the same section (none at the edge → same option). #5381: a module's
 *  section is shown kind by kind — the neighbour is of the line's own kind, else the client's order changes and the screen does not */
export function shiftLine<T extends Opt>(o: T, lineId: string, dir: -1 | 1): T {
  const i = o.lines.findIndex((l) => l.id === lineId);
  if (i < 0) return o;
  const { sectionId: sec, group } = o.lines[i]!;
  const byKind = (o.sections ?? []).some((s) => s.id === sec && isModule(s));
  let j = i + dir;
  while (j >= 0 && j < o.lines.length && (o.lines[j]!.sectionId !== sec || (byKind && o.lines[j]!.group !== group))) j += dir;
  // #4839: a module's line swaps with a neighbour of its own section too (the order among them is the person's)
  if (j < 0 || j >= o.lines.length) return o;
  const lines = [...o.lines];
  [lines[i], lines[j]] = [lines[j]!, lines[i]!];
  return { ...o, lines };
}

/**
 * Move a section: a top one as a whole (with its subsections) before the top section `beforeId` or to the end; a
 * subsection into another top section (`parentId`) or to the top level, before `beforeId` among them. A section with
 * subsections cannot become a subsection (one level); nothing goes into a module's section by hand.
 */
export function moveSection<T extends Opt>(o: T, id: string, to: { parentId?: string; beforeId?: string }): { ok: true; option: T } | { ok: false; reason: MoveFail } {
  const all = o.sections ?? [];
  const s = all.find((x) => x.id === id);
  if (!s) return { ok: false, reason: "missing" };
  if (to.beforeId === id || to.parentId === id) return { ok: false, reason: "self" };
  if (to.parentId) {
    const parent = all.find((x) => x.id === to.parentId);
    if (!parent || parent.parentId) return { ok: false, reason: "missing" };
    if (isModule(parent)) return { ok: false, reason: "module" };
    if (all.some((x) => x.parentId === id)) return { ok: false, reason: "self" };
  }
  const family = [s, ...all.filter((x) => x.parentId === id)];
  const moving = new Set(family.map((x) => x.id));
  const rest = all.filter((x) => !moving.has(x.id));
  const placed = family.map((x, i) => (i === 0 ? ((({ parentId: _p, ...r }) => (to.parentId ? { ...r, parentId: to.parentId } : r))(x) as EstimateSection) : x));
  let at = rest.length;
  if (to.beforeId) {
    const k = rest.findIndex((x) => x.id === to.beforeId);
    if (k >= 0) at = k;
  } else if (to.parentId) {
    const last = Math.max(rest.findIndex((x) => x.id === to.parentId), ...rest.map((x, i) => (x.parentId === to.parentId ? i : -1)));
    at = last + 1;
  }
  return { ok: true, option: withSections(o, [...rest.slice(0, at), ...placed, ...rest.slice(at)]) };
}

/** «Вернуть» of a move: the line back in its section at its old place in the list (the rest of the option is left as it is) */
export function putBack<T extends Opt>(o: T, lineId: string, place: { sectionId?: string; index: number }): T {
  const line = o.lines.find((l) => l.id === lineId);
  if (!line) return o;
  const { sectionId: _s, ...rest } = line;
  const back: CustomLine = place.sectionId ? { ...rest, sectionId: place.sectionId } : rest;
  const others = o.lines.filter((l) => l.id !== lineId);
  const at = Math.max(0, Math.min(place.index, others.length));
  return { ...o, lines: [...others.slice(0, at), back, ...others.slice(at)] };
}

/**
 * The list looks the same: the same rows in the same order at the same depth (a drop that changes nothing the person can see is no
 * move: no buzz, no toast). The order of the array between sections is not seen, so it does not count.
 */
export function sameLayout(a: Opt, b: Opt): boolean {
  const view = (o: Opt) => viewRows(o).map((r) => (r.type === "section" ? `s:${r.section.id}:${r.depth}` : r.type === "line" ? `l:${r.line.id}:${r.depth}` : "u"));
  const x = view(a);
  const y = view(b);
  return x.length === y.length && x.every((k, i) => k === y[i]);
}

/**
 * #2363 q75 (founder 21.11.2026: «по видам, автоматически»): the option as it is SHOWN — with no sections of its own and lines of two
 * kinds or more, its lines stand in kind sections («Материалы · Работа · Услуги», `layoutByKind`) with fixed ids `auto-1…` (in the kinds' order),
 * so the view is the same on every render. Null — show the option as it is (own sections, one kind, a module's lines only).
 */
export function autoGroups<T extends Opt>(o: T): T | null {
  if ((o.sections ?? []).length) return null;
  const kinds = new Set(o.lines.filter((l) => !l.source).map((l) => l.group));
  if (kinds.size < 2) return null;
  let n = 0;
  return layoutByKind(o, () => `auto-${++n}`);
}
