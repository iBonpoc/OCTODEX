/**
 * How many filled accent buttons of one file a person can see AT ONCE (oneAccent.test.ts, #5151). Read from the syntax tree.
 * Apart — only what the code itself shows as never together: the two sides of `a ? b : c`, the returns of `if` / `switch`,
 * and a window (`Sheet`, `ConfirmDialog` …), which covers the screen under it. Everything else is ADDED UP: two `x && <Button>`
 * in a row, a component of the file used twice, a list or a loop (counts twice), exported parts nothing in the file draws.
 * Only what is RETURNED can be apart: what a branch pushes or assigns on the way is added up. A doubt is a sum, never a «no».
 */
import ts from "typescript";

/** what covers the screen: its buttons are counted on their own */
const WINDOWS = new Set(["Sheet", "PickerSheet", "ConfirmDialog", "FullscreenOverlay"]);

interface Seen { screen: number; windows: number[] }
const NONE: Seen = { screen: 0, windows: [] };
/** of the windows only the fullest matters */
const fullest = (a: number[], b: number[]) => (a.length || b.length ? [Math.max(...a, ...b)] : []);
const both = (a: Seen, b: Seen): Seen => ({ screen: a.screen + b.screen, windows: fullest(a.windows, b.windows) });
const either = (a: Seen, b: Seen): Seen => ({ screen: Math.max(a.screen, b.screen), windows: fullest(a.windows, b.windows) });
const all = (xs: Seen[]) => xs.reduce(both, NONE);

type Decl = ts.FunctionDeclaration | ts.VariableDeclaration;
const bodyOf = (d: Decl): ts.Node | undefined => (ts.isFunctionDeclaration(d) ? d.body : d.initializer);

function filled(el: ts.JsxOpeningLikeElement): number {
  const tag = el.tagName.getText();
  const attr = (name: string) => el.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name);
  const variant = attr("variant")?.initializer?.getText();
  if (tag === "Button") return !attr("variant") || /^\{?["']primary["']\}?$/.test(variant!) ? 1 : 0;
  if (tag === "MainStep") return attr("outline") ? 0 : 1;
  if (tag === "StatTile" || tag === "Segmented") return attr("accent") ? 1 : 0;
  return 0;
}

const leaves = (s: ts.Statement | undefined): boolean => {
  if (!s) return false;
  if (ts.isReturnStatement(s) || ts.isThrowStatement(s)) return true;
  if (ts.isBlock(s)) return s.statements.some(leaves);
  if (ts.isIfStatement(s)) return leaves(s.thenStatement) && leaves(s.elseStatement);
  return false;
};

export function visibleFilled(src: string): number {
  const sf = ts.createSourceFile("x.tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const drawn = new Set<Decl>();
  const open = new Set<Decl>();
  /** a part read once is the same wherever it is used again (without it a big screen takes minutes) */
  const known = new Map<Decl, Seen>();

  /** the declaration of the file that the name means at this place */
  const find = (name: string, from: ts.Node): Decl | undefined => {
    for (let n: ts.Node | undefined = from; n; n = n.parent) {
      if (ts.isFunctionLike(n) && n.parameters.some((p) => ts.isIdentifier(p.name) && p.name.text === name)) return undefined;
      if (!ts.isBlock(n) && !ts.isSourceFile(n) && !ts.isCaseClause(n) && !ts.isDefaultClause(n)) continue;
      for (const s of n.statements) {
        if (ts.isFunctionDeclaration(s) && s.name?.text === name) return s;
        if (ts.isVariableStatement(s))
          for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && d.name.text === name) return d;
      }
    }
    return undefined;
  };

  const ref = (id: ts.Identifier): Seen => {
    const d = find(id.text, id);
    const body = d && bodyOf(d);
    if (!d || !body || open.has(d)) return NONE;
    drawn.add(d);
    const had = known.get(d);
    if (had) return had;
    open.add(d);
    const out = ev(body);
    open.delete(d);
    known.set(d, out);
    return out;
  };

  /** a run of statements: what it returns (one of the ways) and what it adds on the way (all of it stays) */
  interface Run { side: Seen; ret: Seen }
  const EMPTY: Run = { side: NONE, ret: NONE };
  const run = (list: readonly ts.Statement[]): Run => {
    const [s, ...rest] = list;
    if (!s) return EMPTY;
    if (ts.isReturnStatement(s)) return { side: NONE, ret: s.expression ? ev(s.expression) : NONE };
    if (ts.isBlock(s)) return run([...s.statements, ...rest]);
    if (ts.isIfStatement(s)) {
      const then = run([s.thenStatement]);
      const other = s.elseStatement ? run([s.elseStatement]) : EMPTY;
      const after = run(rest);
      const side = all([ev(s.expression), then.side, other.side, after.side]);
      if (leaves(s.thenStatement)) return { side, ret: either(then.ret, both(other.ret, after.ret)) };
      if (leaves(s.elseStatement)) return { side, ret: either(other.ret, both(then.ret, after.ret)) };
      return { side, ret: all([then.ret, other.ret, after.ret]) };
    }
    if (ts.isSwitchStatement(s)) {
      // a clause that runs on into the next one is added to it
      const ways: Run[] = [];
      let way = EMPTY;
      let ends = true;
      for (const c of s.caseBlock.clauses) {
        const part = run(c.statements.filter((x) => !ts.isBreakStatement(x)));
        way = { side: both(way.side, part.side), ret: both(way.ret, part.ret) };
        const last = c.statements[c.statements.length - 1];
        const stops = !!last && (ts.isBreakStatement(last) || leaves(last));
        if (stops || c === s.caseBlock.clauses[s.caseBlock.clauses.length - 1]) {
          ways.push(way);
          way = EMPTY;
        }
        if (last && !leaves(last)) ends = false;
      }
      const after = run(rest);
      const chosen = ways.map((w) => w.ret).reduce(either, NONE);
      const side = all([ev(s.expression), ...ways.map((w) => w.side), after.side]);
      // every way out returns → what stands after the switch is one more way, else it is drawn with the chosen one
      return { side, ret: ends ? either(chosen, after.ret) : both(chosen, after.ret) };
    }
    const first = ev(s);
    const after = run(rest);
    return { side: both(first, after.side), ret: after.ret };
  };
  const statements = (list: readonly ts.Statement[]): Seen => {
    const out = run(list);
    return both(out.side, out.ret);
  };
  /** what a loop draws, it may draw again */
  const twice = (x: Seen): Seen => ({ screen: x.screen * 2, windows: x.windows });

  function ev(n: ts.Node): Seen {
    // a declaration is counted where it is used
    if (ts.isFunctionDeclaration(n) || ts.isTypeNode(n) || ts.isImportDeclaration(n)) return NONE;
    if (ts.isVariableStatement(n)) return all(n.declarationList.declarations.filter((d) => !ts.isIdentifier(d.name)).map((d) => (d.initializer ? ev(d.initializer) : NONE)));
    if (ts.isBlock(n)) return statements(n.statements);
    if (ts.isIdentifier(n)) return ref(n);
    if (ts.isPropertyAccessExpression(n)) return ev(n.expression);
    if (ts.isPropertyAssignment(n)) return ev(n.initializer);
    if (ts.isShorthandPropertyAssignment(n)) return ref(n.name);
    if (ts.isConditionalExpression(n)) return both(ev(n.condition), either(ev(n.whenTrue), ev(n.whenFalse)));
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && /^(map|flatMap|forEach|reduce)$/.test(n.expression.name.text))
      return both(ev(n.expression.expression), twice(all(n.arguments.map(ev))));
    if (ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n) || ts.isWhileStatement(n) || ts.isDoStatement(n)) {
      const kids: Seen[] = [];
      n.forEachChild((c) => void kids.push(ev(c)));
      return twice(all(kids));
    }
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
      const el = ts.isJsxElement(n) ? n.openingElement : n;
      const tag = el.tagName;
      let out: Seen = { screen: filled(el), windows: [] };
      for (const a of el.attributes.properties) {
        if (ts.isJsxSpreadAttribute(a)) out = both(out, ev(a.expression));
        else if (a.initializer) out = both(out, ev(a.initializer));
      }
      if (ts.isJsxElement(n)) out = both(out, all(n.children.map(ev)));
      // `<P.X />` is drawn from `P`, whatever part of it
      let root: ts.Node = tag;
      while (ts.isPropertyAccessExpression(root)) root = root.expression;
      if (ts.isIdentifier(root)) out = both(out, ref(root));
      return WINDOWS.has(tag.getText()) ? { screen: 0, windows: [out.screen, ...out.windows] } : out;
    }
    const kids: Seen[] = [];
    n.forEachChild((c) => void kids.push(ev(c)));
    return all(kids);
  }

  // every top part that nothing else draws (the screen, the exported parts) is taken together, and so is a part declared but never
  // used by name: nothing leaves the count by being unseen
  const decls: Decl[] = [];
  const collect = (n: ts.Node) => {
    if (ts.isFunctionDeclaration(n) || (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name))) decls.push(n as Decl);
    ts.forEachChild(n, collect);
  };
  collect(sf);
  const names = new Map<string, number>();
  const uses = (n: ts.Node) => {
    if (ts.isIdentifier(n)) names.set(n.text, (names.get(n.text) ?? 0) + 1);
    ts.forEachChild(n, uses);
  };
  uses(sf);
  const used = (d: Decl) => (names.get((d.name as ts.Identifier | undefined)?.text ?? "") ?? 0) > 1;
  let total = all(sf.statements.filter((s) => !ts.isVariableStatement(s)).map(ev));
  for (const pass of [(d: Decl) => !used(d), () => true]) {
    for (const d of decls) {
      const body = bodyOf(d);
      const top = ts.isSourceFile(d.parent) || (ts.isVariableDeclaration(d) && ts.isSourceFile(d.parent.parent.parent));
      if (!body || drawn.has(d) || !pass(d) || (!top && used(d))) continue;
      drawn.add(d);
      open.add(d);
      total = both(total, ev(body));
      open.delete(d);
    }
  }
  return Math.max(total.screen, ...total.windows);
}
