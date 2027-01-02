const {chromium}=require('playwright');const path=require('path');(async()=>{const b=await chromium.launch();
const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,colorScheme:'dark'});
await p.goto('file://'+path.resolve(__dirname,'../menu-settings-page.html'));await p.waitForTimeout(500);
console.log(await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth,document.body.scrollHeight]));
await p.screenshot({path:path.resolve(__dirname,'../menu-settings-390.jpg'),fullPage:true,type:'jpeg',quality:50,scale:'css'});await b.close()})()
