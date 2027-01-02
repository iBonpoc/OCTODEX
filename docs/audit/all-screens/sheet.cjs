// обзорные листы: node sheet.cjs out.png "подпись|файл" ... (список из json)
const fs=require("fs"),path=require("path");
const {chromium}=require(path.resolve(__dirname,"../../../node_modules/playwright"));
(async()=>{const [spec]=process.argv.slice(2);const {out,title,items,cols,w}=JSON.parse(fs.readFileSync(spec));
const b=await chromium.launch();const p=await b.newPage({viewport:{width:cols*(w+16)+16,height:600},deviceScaleFactor:1});
const esc=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;");
const html=`<body style="margin:0;padding:8px;background:#777;font:12px sans-serif;color:#000"><h2 style="margin:4px 8px;color:#fff">${esc(title)}</h2><div style="display:grid;grid-template-columns:repeat(${cols},${w}px);gap:16px;padding:8px;align-items:start">`+
items.map(i=>`<figure style="margin:0;background:#fff;padding-bottom:4px"><figcaption style="padding:4px;height:30px;overflow:hidden">${esc(i.title)}</figcaption><img src="data:image/png;base64,${fs.readFileSync(i.file).toString("base64")}" style="width:${w}px;max-height:${w*2.4}px;object-fit:cover;object-position:top;display:block"></figure>`).join("")+"</div></body>";
await p.setContent(html,{waitUntil:"load"});await p.screenshot({path:out,fullPage:true});await b.close();})();
