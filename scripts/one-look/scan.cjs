/**
 * #5151: the ways a screen leaves the one look that the older guards of the view do not see (designSystem.test.ts looks for a
 * `key: 12` and a colour next to its key; radiusRoles — corners). Reads the code with the TypeScript API.
 *   node scripts/one-look/scan.cjs          — counts by kind
 * The guard is apps/mobile/test/oneLook.test.ts. A line with `ds-allow` is skipped (dsExceptions.test.ts asks it for a «да»).
 */
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const SRC = path.join(__dirname, "../../apps/mobile/src");
/** not the look: words, the showcase, demo data, the colours of materials (rule 2 names them) */
const SKIP = /^(i18n\/|features\/showcase\/|legal\/)|(^|\/)(seed|colorHex)\.ts$|demo/i;

const KINDS = {
  arrow: "стрелка или «›» написана на месте",
  number: "число в размере или отступе (в условии, расчёте, свойстве)",
  math: "свой размер, посчитанный из токенов",
  spacing: "свой отступ на экране: ступень `space`, а не ритм `rhythm` и не часть из src/ui",
  height: "своя высота или ширина на экране",
  icon: "размер значка не из размеров значков",
  text: "своя надпись: кегль, интерлиньяж, насыщенность поверх роли текста",
  motion: "анимация со своим временем или с временем по умолчанию",
  color: "цвет строкой вне темы",
};

const SPACING = /^(padding|margin)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End)?$|^(gap|rowGap|columnGap)$/;
const BOX = /^(height|width|minHeight|minWidth|maxHeight|maxWidth)$/;
const LOOK = new RegExp(`${SPACING.source}|${BOX.source}|^(top|left|right|bottom|fontSize|lineHeight|letterSpacing|strokeWidth|hitSlop|borderWidth|border(Top|Bottom|Left|Right)Width)$`);
const TEXT_KEYS = /^(fontSize|lineHeight|fontFamily|fontWeight|letterSpacing)$/;
const TOKENS = /\b(space|spaceHalf|size|radius|rhythm|component|layout)\b/;
const ICON_OK = /(\.(icon\w*|glyph|picture|mark)|\(component\.[\w.]+\))$/;
const ARROWS = /[›‹⌄⌃▾▸▼▲❯❮]|^chevron/i;
const ANIM = /(^|\.)(withTiming|withSpring|timing|spring)$/;
const ENTERING = /^(Fade|Slide|Zoom|Stretch|Bounce|Flip|Lightspeed|Pinwheel|Roll|Rotate)(In|Out)\w*$|^(LinearTransition|Layout)$/;

const one = (s) => s.replace(/\s+/g, " ").slice(0, 80);

/** numbers written inside an expression, 0 and 1 aside; an index of a scale (`space[4]`) is a name, not a number */
function literals(node) {
  let n = 0;
  (function walk(x) {
    if (ts.isElementAccessExpression(x)) return walk(x.expression);
    const half = x.text === "2" && x.parent && ts.isBinaryExpression(x.parent) && ["*", "/"].includes(x.parent.operatorToken.getText()); // centring
    if (ts.isNumericLiteral(x) && Number(x.text) > 1 && !half) n++;
    ts.forEachChild(x, walk);
  })(node);
  return n;
}
const isMath = (x) => {
  let found = false;
  (function walk(n) {
    if (ts.isBinaryExpression(n) && ["+", "-", "*", "/"].includes(n.operatorToken.getText()) && TOKENS.test(n.getText())) found = true;
    ts.forEachChild(n, walk);
  })(x);
  return found;
};

/** [{ kind, line, text }] of one file; `rel` — its path under src */
function scan(source, rel) {
  const sf = ts.createSourceFile(rel, source, ts.ScriptTarget.Latest, true, rel.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = source.split("\n");
  const screen = !rel.startsWith("ui/");
  const hits = [];
  const add = (kind, node, text) => {
    const line = sf.getLineAndCharacterOfPosition(node.getStart()).line;
    if (!lines[line].includes("ds-allow")) hits.push({ kind, line: line + 1, text: one(text ?? node.getText()) });
  };
  const value = (name, v, node) => {
    if (!LOOK.test(name) || /<\w/.test(v.getText())) return; // `top:` of a layout object that holds a part, not a style
    const text = `${name}: ${v.getText()}`;
    if (literals(v)) return add("number", node, text);
    if (isMath(v)) return add("math", node, text);
    if (!screen) return;
    if (SPACING.test(name) && /\bspace(Half)?\b/.test(v.getText())) add("spacing", node, text);
    else if (BOX.test(name) && /\b(space|spaceHalf|size|component)\b/.test(v.getText())) add("height", node, text);
  };
  const tagOf = (attr) => attr.parent.parent.tagName?.getText();
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isLiteralTypeNode(node)) return;
    if (ts.isPropertyAssignment(node)) value(node.name.getText(), node.initializer, node);
    if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText();
      const v = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
      const tag = tagOf(node);
      if (v) {
        if ((tag === "Icon" && (name === "s" || name === "size")) || /^icon(Size|S)$/.test(name)) {
          const t = v.getText();
          if (TOKENS.test(t) && !t.split(/[?:]/).slice(t.includes("?") ? 1 : 0).every((p) => ICON_OK.test(p.trim()))) add("icon", node, `${tag} ${name}={${t}}`);
          else if (literals(v)) add("icon", node, `${tag} ${name}={${t}}`);
        } else if (tag === "T" && name === "w") add("text", node, `T w=${node.initializer.getText()}`);
        else value(name, v, node);
      }
      if (tag === "T" && name === "style" && v)
        (function walk(x) {
          if (ts.isPropertyAssignment(x) && TEXT_KEYS.test(x.name.getText())) add("text", x, `T style ${x.getText()}`);
          ts.forEachChild(x, walk);
        })(v);
    }
    if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) {
      const t = node.text.trim();
      if (ARROWS.test(t)) add("arrow", node, t);
      if (/^(#[0-9a-fA-F]{3,8}|rgba?\([\d.,\s]+\))$/.test(t)) add("color", node, t);
    }
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText();
      const [, config] = node.arguments;
      if (ANIM.test(name)) {
        // the time is written here, or nobody gave one (the library's 300 ms / its own spring)
        const timed = config && (!ts.isObjectLiteralExpression(config) || config.properties.some((p) => p.name?.getText() === "duration" && !(p.initializer && literals(p.initializer))));
        const sprung = /spring$/i.test(name) && config && /motion\.|Spring|spring/.test(config.getText());
        if (/spring$/i.test(name) ? !sprung : !timed) add("motion", node, node.getText());
      }
      if (/\.(duration|delay)$/.test(name) && node.arguments.some((a) => literals(a))) add("motion", node, `.${name.split(".").pop()}(${node.arguments[0].getText()})`);
      if (/LayoutAnimation\.(configureNext|easeInEaseOut|linear|spring)/.test(name)) add("motion", node);
    }
    // `entering={FadeIn}` — the library's own time
    if (ts.isJsxAttribute(node) && /^(entering|exiting|layout)$/.test(node.name.getText()) && node.initializer) {
      const t = node.initializer.getText().replace(/^\{|\}$/g, "");
      if (ENTERING.test(t.split(/[.(]/)[0]) && !/\.(duration|springify)\(/.test(t)) add("motion", node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

function files(dir = SRC, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) files(p, out);
    else if (/\.tsx?$/.test(f.name) && !SKIP.test(path.relative(SRC, p).split(path.sep).join("/"))) out.push(p);
  }
  return out;
}
const scanAll = () => files().flatMap((f) => { const rel = path.relative(SRC, f).split(path.sep).join("/"); return scan(fs.readFileSync(f, "utf8"), rel).map((h) => ({ ...h, file: rel })); });

module.exports = { KINDS, scan, scanAll };
if (require.main === module) {
  const all = scanAll();
  for (const [k, title] of Object.entries(KINDS)) console.log(k.padEnd(8), String(all.filter((h) => h.kind === k).length).padStart(5), title);
  if (process.argv[2]) for (const h of all.filter((x) => x.kind === process.argv[2]).filter((_, i) => i % 7 === 0).slice(0, 40)) console.log(h.file, h.line, h.text);
}
