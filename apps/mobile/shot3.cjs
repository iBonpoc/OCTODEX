const {chromium}=require('playwright');const {serveDist}=require('./e2e/serve.cjs');
(async()=>{const s=await serveDist(__dirname+'/dist');const b=await chromium.launch();const out=process.argv[2];
const one=async([n,pr,h,tab,act])=>{const c=await b.newContext({viewport:{width:390,height:h},deviceScaleFactor:2,colorScheme:'dark',locale:'ru-RU',timezoneId:'America/Los_Angeles'});
await c.addInitScript((v)=>localStorage.setItem('proto',v),pr);await c.clock.install({time:new Date('2027-01-06T20:00:00Z')});
const p=await c.newPage();await p.goto(s.base+'/lead/l1?tab='+tab);await p.getByTestId('lead-screen').first().waitFor();await p.waitForTimeout(1200);
if(act){await p.getByTestId(act).locator('visible=true').first().click();await p.waitForTimeout(1500)}
await p.screenshot({path:`${out}/${n}.png`});await c.close()};
await Promise.all([['overview-1-full','1',1420,'overview'],['overview-3-full','3',1420,'overview'],['files-1-390-dark','1',844,'files'],['chat-1-full','2',1020,'chat'],['reply','2',844,'chat','lead-next-reply'],['fold','2',844,'overview','lead-header-toggle']].map(one));
await b.close();process.exit(0)})()
