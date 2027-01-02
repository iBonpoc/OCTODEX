/** Карточка клиента без сети (переключатель «Проверка: режим без сети» в профиле): node offline.cjs <dist> <куда.json>. Каждое действие — с чистого листа. */
const fs=require("node:fs"),path=require("node:path");const ROOT=path.resolve(__dirname,"../../.."),E=path.join(ROOT,"apps/mobile/e2e");
const {chromium}=require(path.join(ROOT,"node_modules/playwright"));const {serveDist}=require(path.join(E,"serve.cjs"));const {settle}=require(path.join(E,"settle.cjs"));
const btn=(n)=>async(p)=>{const top=p.locator('[role="menu"],[aria-modal="true"]').filter({visible:true});const root=(await top.count())?top.last():p;await root.locator('[role="button"],[role="menuitem"],[role="tab"],button,[role="checkbox"],[role="option"],[role="radio"]').filter({visible:true}).filter({hasText:n}).or(root.getByRole("button",{name:n}).filter({visible:true})).first().click();};
const fill=(ph,v)=>async(p)=>{const top=p.locator('[aria-modal="true"]').filter({visible:true});const root=(await top.count())?top.last():p;const f=root.getByLabel(ph).or(root.getByPlaceholder(ph)).filter({visible:true}).first();await f.fill(v);};
const A={
 "просто открыл":[],
 "статус → В архив":[btn(/Активный/),btn(/^В архив/),btn(/^В архив$/)],
 "метка":[btn(/VIP/),btn(/Избранный/),btn(/^Готово/)],
 "заметка":[btn(/^История/),fill(/Новая заметка/,"test"),btn(/Добавить заметку|^Добавить$/)],
 "задача":[btn(/Создать для/),btn(/Новая задача/),fill(/Что сделать/,"test"),btn(/^Сохранить$/)],
 "адрес":[btn(/Создать для/),btn(/Добавить объект/),fill(/Улица и дом/,"12 Test St"),fill(/Город/,"Pasadena"),btn(/^Сохранить/)],
 "звонок":[btn(/^Позвонить/),btn(/Поговорили/),btn(/Сохранить звонок/)],
 "SMS":[btn(/^SMS: /),btn(/Еду к вам/),btn(/^Отправить/)],
 "Выезжаю":[btn(/^Выезжаю/)],
 "новая смета":[btn(/Создать для/),btn(/Создать смету/)],
};
(async()=>{const s=await serveDist(path.resolve(process.argv[2])),b=await chromium.launch(),out={};const q=Object.entries(A);await Promise.all([0,1].map(async()=>{while(q.length){const [n,steps]=q.shift();const c=await b.newContext({viewport:{width:390,height:844},locale:"en-US",reducedMotion:"reduce"});await c.addInitScript(()=>{window.open=()=>null;localStorage.setItem("octo.e2e.moduleDemo.v1","on");if(!localStorage.getItem("octo.lang.v1")){localStorage.setItem("octo.lang.v1",'"ru"');localStorage.setItem("octo.devMode.v1","true")}});const p=await c.newPage();p.setDefaultTimeout(5000);const calm=async()=>{await settle(p,{quietMs:200,maxMs:2500}).catch(()=>{});await p.waitForTimeout(300)};
 try{await p.goto(s.base+"/settings/profile");await calm();const sw=p.getByRole("switch",{name:/режим без сети/}).filter({visible:true}).first();await sw.scrollIntoViewIfNeeded();await sw.click();await p.waitForTimeout(300);await p.evaluate(()=>{history.pushState(null,"","/client/c1");dispatchEvent(new PopStateEvent("popstate",{state:null}))});await p.waitForTimeout(600);await calm();
 for(const st of steps){await st(p);await calm()}
 out[n]=await p.evaluate(()=>{const v=(e)=>e.getBoundingClientRect().height>0;return{url:location.pathname+location.search,toast:[...document.querySelectorAll('[data-testid^="toast"]')].filter(v).map(e=>e.innerText.replace(/\n+/g," · "))[0]||"",win:[...document.querySelectorAll('[aria-modal="true"]')].filter(v).map(e=>e.innerText.replace(/\s+/g," ").slice(0,200)).pop()||"",net:(document.body.innerText.match(/[^\n]*(?:Без сети|нет сети|в очереди)[^\n]*/gi)||[]).slice(0,3)}})}catch(e){out[n]={error:String(e.message).split("\n")[0]}}await c.close()}}));await b.close();s.close();fs.writeFileSync(process.argv[3],JSON.stringify(out,null,1));for(const k in A)console.log(k,JSON.stringify(out[k]))})();
