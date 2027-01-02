/**
 * #5151 «испытание токенами»: the values of `packages/design-tokens` and the one place they are swapped in.
 * `instrument()` writes `__trial("radius", radius);` right AFTER each token object of index.ts (so a token derived from another
 * one — `component.sheetRadius: radius.sheet` — follows, as it would after a real edit); the app reads `globalThis.__TOKEN_TRIAL__`
 * ({"radius.button": 27}) at start. The file is put back after the build: nothing of this is committed.
 */
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const FILE = path.join(__dirname, "../../packages/design-tokens/src/index.ts");
const OBJECTS = ["font", "space", "spaceHalf", "rhythm", "radius", "size", "motion", "gesture", "component", "layout", "pastels", "accents", "themes"];

function load() {
  const src = fs.readFileSync(FILE, "utf8").replace(/^export (\*|\{).*from .*$/gm, "");
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  new Function("exports", "module", "require", js)(mod.exports, mod, require);
  return mod.exports;
}

function leaves(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    const p = `${prefix}.${k}`;
    if (v && typeof v === "object" && !Array.isArray(v)) leaves(v, p, out);
    else out.push([p, v]);
  }
  return out;
}

const rgb = (s) => {
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(s);
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
};

/** not a length or a time: a count, a share, a threshold — left as it is */
const NOT_A_LOOK = /Rows|Items|Chars|Steps|searchFrom|From|Ratio|Opacity|opacity|Alpha|Scale|logoPx|levels|round\.|\.pill$|\.chip$|tracking|lineHeight|minSize|spring|signInk|Velocity|breakpoint/;

/**
 * A mark of its own for every token, small enough that the screens stay as they are: a number gets k/64 px (ms), a colour a step
 * of a few units. A value seen on screen then says which token it came from; a whole number is written by hand.
 */
function fingerprints() {
  const t = load();
  const set = {};
  const taken = new Set();
  const takenColor = new Set();
  const colorOf = new Map(); // "r,g,b" → token paths
  const numberOf = new Map(); // value → token path
  for (const name of OBJECTS) {
    if (!t[name] && name !== "pastels" && name !== "accents") continue;
    for (const [p, v] of leaves(t[name] ?? {}, name)) {
      if (typeof v === "number") {
        if (!Number.isInteger(v) || v < 2 || v >= 999 || NOT_A_LOOK.test(p)) continue;
        let k = 1;
        while (taken.has(v + k / 64) || Number.isInteger(v + k / 64)) k++;
        taken.add(v + k / 64);
        set[p] = v + k / 64;
        numberOf.set(v + k / 64, p);
      } else if (typeof v === "string" && rgb(v)) {
        const [r, g, b, a] = rgb(v);
        let n = 1;
        let c;
        do {
          c = [r, g, b].map((x, i) => { const d = Math.floor(n / 5 ** i) % 5; return x > 250 ? x - d : x + d; });
          n++;
        } while (takenColor.has(c.join(",")));
        takenColor.add(c.join(","));
        set[p] = a === 1 ? `#${c.map((x) => x.toString(16).padStart(2, "0")).join("")}` : `rgba(${c.join(",")},${a})`;
        colorOf.set(c.join(","), p);
      }
    }
  }
  return { set, numberOf, colorOf };
}

const HELPER = `
function __trial(name: string, obj: any) {
  const all = (globalThis as any).__TOKEN_TRIAL__;
  if (!all) return;
  for (const key of Object.keys(all)) {
    const parts = key.split(".");
    if (parts[0] !== name) continue;
    let o = obj;
    for (const part of parts.slice(1, -1)) o = o[part];
    o[parts[parts.length - 1]!] = all[key];
  }
}
`;

/** patches index.ts; returns the function that puts it back */
function instrument() {
  const src = fs.readFileSync(FILE, "utf8");
  if (src.includes("__trial(")) throw new Error("index.ts is still patched by an earlier run — git checkout packages/design-tokens/src/index.ts");
  const sf = ts.createSourceFile(FILE, src, ts.ScriptTarget.Latest, true);
  const cuts = [];
  for (const s of sf.statements) {
    if (!ts.isVariableStatement(s)) continue;
    const name = s.declarationList.declarations[0].name.getText();
    if (OBJECTS.includes(name)) cuts.push([s.end, `\n__trial("${name}", ${name});`]);
  }
  let out = src;
  for (const [at, text] of cuts.sort((a, b) => b[0] - a[0])) out = out.slice(0, at) + text + out.slice(at);
  fs.writeFileSync(FILE, out + HELPER);
  return () => fs.writeFileSync(FILE, src);
}

module.exports = { load, leaves, rgb, fingerprints, instrument };
