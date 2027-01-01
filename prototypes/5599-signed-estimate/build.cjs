// node build.cjs <out.html>; run from anywhere: every path is taken from this file
const path = require("path"), fs = require("fs"), R = path.resolve(__dirname, "../.."), es = require(process.env.ESBUILD || "esbuild");
const DS = R + "/design/gorix-ds/tokens/", out = process.argv[2] || __dirname + "/index.html";
const r = es.buildSync({ entryPoints: [__dirname + "/app.js"], bundle: true, write: false, format: "iife", minify: true, charset: "utf8", target: "es2020", alias: { "@octo/estimating-engine": __dirname + "/engine.cjs", ICONS: __dirname + "/icons.js" }, logLevel: "error" });
const css = ["foundation.css", "theme.css", "status.css", "print.css"].map((f) => fs.readFileSync(DS + f, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/--(draw|shop|brand|house|dur-brand|print-(?!paper|ink|mut|rule|ok))[\w-]*:[^;}]*;?/g, "");
const b = (f) => fs.readFileSync(__dirname + "/" + f, "base64");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, fs.readFileSync(__dirname + "/shell.html", "utf8").replace("@@CSS@@", () => css).replace("/*JS*/", () => r.outputFiles[0].text.replace(/<\/script/g, "<\\/script")).replace("@@F4@@", () => b("inter4.woff2")).replace("@@F5@@", () => b("inter5.woff2")).replace("@@F6@@", () => b("inter6.woff2")));
console.log("ok", fs.statSync(out).size >> 10, "KB");
