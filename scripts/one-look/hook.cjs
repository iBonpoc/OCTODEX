/* `node -r scripts/one-look/hook.cjs <runner>`: every browser context of the runner gets the swapped tokens and the collector. */
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const OUT = process.env.OL_OUT;
const trial = fs.readFileSync(path.join(OUT, "trial.json"), "utf8");
const names = fs.readFileSync(path.join(OUT, "names.json"), "utf8");
const collect = fs.readFileSync(path.join(__dirname, "collect.js"), "utf8");
const out = path.join(OUT, "records.jsonl");

async function arm(ctx) {
  await ctx.exposeBinding("__olPush", (_, line) => fs.appendFileSync(out, line + "\n"));
  await ctx.addInitScript(`window.__TOKEN_TRIAL__ = ${trial}; window.__OL_NAMES__ = ${names};`);
  await ctx.addInitScript(collect);
  return ctx;
}
const load = Module._load;
Module._load = function (request, ...rest) {
  const m = load.call(this, request, ...rest);
  if (m && m.chromium && !m.__ol) {
    m.__ol = true;
    const launch = m.chromium.launch.bind(m.chromium);
    m.chromium.launch = async (...a) => {
      const b = await launch(...a);
      const newContext = b.newContext.bind(b);
      b.newContext = async (...x) => arm(await newContext(...x));
      return b;
    };
  }
  return m;
};
