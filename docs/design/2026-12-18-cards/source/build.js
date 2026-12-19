const fs=require('fs');const C=JSON.parse(fs.readFileSync('contrast.json'));
const I={
ph:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
msg:'<path d="M4 5h16v11H9l-5 4z"/>',nav:'<path d="M12 3 5 20l7-4 7 4z"/>',chv:'<path d="m6 9 6 6 6-6"/>',bk:'<path d="m15 5-7 7 7 7"/>',
fwd:'<path d="m9 5 7 7-7 7"/>',more:'<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
clk:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
new:'<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>',
send:'<path d="M21 3 10 14"/><path d="M21 3 14 21l-4-7-7-4z"/>',cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
calok:'<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4"/>',
alert:'<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.5" r=".6" fill="currentColor"/>',
okc:'<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/>',xc:'<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
reply:'<path d="M10 8 5 13l5 5"/><path d="M5 13h9a5 5 0 0 0 5-5V6"/>',check:'<path d="m5 12.5 4.5 4.5L19 7.5"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',
plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',search:'<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
pin:'<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
key:'<circle cx="8" cy="14" r="4"/><path d="m11 11 8-8M16 6l2.5 2.5M14 8l2 2"/>',ruler:'<path d="M3 15 15 3l6 6L9 21z"/><path d="m7 11 2 2M10 8l2 2M13 5l2 2"/>',
home:'<path d="M4 11 12 4l8 7v9H4z"/><path d="M10 20v-5h4v5"/>',users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
brief:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M3 12h18"/>',dollar:'<path d="M12 3v18M16.5 7.5c0-1.9-2-3-4.5-3s-4.5 1.1-4.5 3 2 2.7 4.5 3.3 4.5 1.4 4.5 3.4-2 3.3-4.5 3.3-4.5-1.2-4.5-3"/>',
grid:'<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
sort:'<path d="M4 7h16M7 12h10M10 17h4"/>',task:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',bat:'',
};
const ic=(n,cls='')=>`<svg class="${cls}" viewBox="0 0 24 24">${I[n]}</svg>`;
const ST={new:['info','new','New'],replied:['info','reply','Replied'],booked:['ok','calok','Booked'],esent:['warn','send','Estimate sent'],won:['ok','okc','Won'],lost:['bad','xc','Lost'],declined:['bad','x','Declined'],
sent:['info','send','Sent'],sched:['info','cal','Scheduled'],overdue:['bad','alert','Overdue'],active:['ok','okc','Active']};
const badge=(k)=>{const [t,i,w]=ST[k];return `<span class="badge b-${t}">${ic(i)}${w}${ic('chv','ch')}</span>`};
const sbar=`<div class="sbar"><span>9:41</span><span class="sbi"><svg viewBox="0 0 30 14"><rect x="1" y="1" width="24" height="12" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".5"/><rect x="3" y="3" width="17" height="8" rx="2" fill="currentColor" stroke="none"/><path d="M27 5v4" stroke="currentColor" stroke-width="1.4" opacity=".5"/></svg></span></div>`;
const head=(back,kick,title,st,line,nav=true)=>`${sbar}<div class="top"><span class="b t">${ic('bk')}${back}</span><span class="rr"><span class="t">Edit</span><span class="t">${ic('more')}</span></span></div>
<div class="p"><div class="kk">${kick}</div><div class="nm">${title}${ic('chv')}</div><div class="st">${badge(st)}<span class="sub">${line}</span></div>`;
const tabs=(arr)=>`<div class="tabs"><div class="tin">${arr.map((t,i)=>`<span class="${i==0?'on':''}">${t}</span>`).join('')}</div></div>`;
const seg=(arr)=>`<div class="seg">${arr.map((t,i)=>`<span class="${i==0?'on':''}">${t}</span>`).join('')}</div>`;
const bar=(hint,main,route=true,hintIcon='clk',hintCls='')=>`<div class="bar"><div class="hint">${ic(hintIcon,hintCls)}${hint}</div><div class="btns"><div class="sb">${ic('ph')}Call</div><div class="sb">${ic('msg')}Text</div>${route?`<div class="sb">${ic('nav')}Route</div>`:''}<div class="mb">${main}</div></div></div>`;
const un=n=>`<i class="un">${n}</i>`;
const leadBody=`${tabs(['Overview','Chat'+un(1),'Estimates','Files'])}
<div class="h">Next task</div><div class="grp"><div class="r"><span class="cb"></span><div class="f1">Call Kevin back<div class="sub">Due today 10:15 AM · Alex Petrov</div></div></div></div>
<div class="h">Request · ASAP</div><div class="grp"><div class="r"><div class="f1">Water heater replacement<div class="sub">“Water heater is leaking in the garage, need a replacement quote. 40 gal gas.”</div></div></div></div>
<div class="h">Last message</div><div class="grp"><div class="r"><div class="f1 sub2">Kevin · 4 min ago<div class="q">“Can someone come today? Water is on the floor.”</div></div>${ic('fwd','mu')}</div></div>
</div>`;
const lead=(cls)=>`<div class="s ${cls}">${head('Leads','LEA-0001','Kevin Brooks','new','Thumbtack · 4 min ago')}${leadBody}${bar('<b class="w">Waiting 4 min</b> · first 15 min decide','Book visit',true,'clk','w')}</div>`;
const estBody=`${seg(['Lines','Activity','Files'])}
<div class="grp mt">${[['Water heater 40 gal gas','$1,450.00'],['Expansion tank','$95.00'],['Gas flex line, shut-off valve','$60.00'],['Removal & disposal','$180.00'],['Permit','$45.00'],['Labor','$650.00']].map(([a,b])=>`<div class="r"><span class="f1">${a}</span><span class="num">${b}</span></div>`).join('')}</div>
<div class="grp mt"><div class="r"><span class="sub f1">Subtotal · Tax</span><span class="num sub">$2,480.00 · $200.00</span></div><div class="r"><b class="f1">Total</b><b class="num">$2,680.00</b></div><div class="r"><span class="sub f1">Deposit 10 %</span><span class="num">$248.00</span></div></div></div>`;
const est=(cls)=>`<div class="s ${cls}">${head('Estimates','EST-0042 · Sarah Mitchell','Water heater','sent','$2,680.00 · opened 2× · 3 days ago')}${estBody}${bar('3 days no reply · valid until Jan 1','Remind Sarah')}</div>`;
// screen 2 sheet
const crow=(n,s)=>`<div class="r"><div class="f1">${n}<div class="sub">${s}</div></div><span class="ib">${ic('msg')}</span><span class="ib">${ic('ph')}</span></div>`;
const arow=(n,s)=>`<div class="r"><div class="f1">${n}<div class="sub">${s}</div></div><span class="ib">${ic('nav')}</span></div>`;
const s2=`<div class="s d">${head('Leads','LEA-0001','Kevin Brooks','new','Thumbtack · 4 min ago')}${leadBody}${bar('<b class="w">Waiting 4 min</b> · first 15 min decide','Book visit')}<div class="dim"></div>
<div class="sheet"><div class="grab"></div><div class="shh"><div><div class="kk">LEA-0001</div><div class="sht">Kevin Brooks</div></div><span class="ib">${ic('x')}</span></div>
<div class="h">Contacts</div><div class="grp">${crow('Kevin Brooks','Mobile · (818) 555-0142')}${crow('Linda Brooks','Spouse · (818) 555-0177')}</div>
<div class="h">Addresses</div><div class="grp">${arow('16830 Ventura Blvd, Apt 4','Encino, CA 91436 · Home')}${arow('4512 Hazeltine Ave','Sherman Oaks, CA 91423 · Rental')}</div>
<div class="h">Related</div><div class="grp"><div class="r"><span class="ri">${ic('ruler')}</span><div class="f1">Gutter measurement<div class="sub">Not measured yet</div></div>${ic('fwd','mu')}</div></div>
<div class="h">Details</div><div class="grp"><div class="r"><span class="sub f1">Source</span><span>Thumbtack</span></div><div class="r"><span class="sub f1">Owner</span><span>Alex Petrov</span></div><div class="r"><span class="sub f1">Created</span><span>Dec 18, 9:37 AM</span></div></div></div></div>`;
// screen 3 status menu
const mi=(k,on,extra='')=>{const [t,i,w]=ST[k];return `<div class="mi"><span class="mic c-${t}">${ic(i)}</span><span class="f1">${w}${extra?`<span class="sub"> · ${extra}</span>`:''}</span>${on?ic('check','ck'):''}</div>`};
const s3=`<div class="s d">${head('Leads','LEA-0001','Kevin Brooks','new','Thumbtack · 4 min ago')}${leadBody}${bar('<b class="w">Waiting 4 min</b> · first 15 min decide','Book visit')}<div class="dim"></div>
<div class="menu"><div class="mh">Set status by hand</div>${mi('new',1)}${mi('replied')}${mi('booked')}${mi('esent')}${mi('won')}${mi('lost',0,'asks reason')}${mi('declined',0,'asks reason')}<div class="mf">${ic('undo')}You can undo for 5 s after a change</div></div>
<div class="toastw"><div class="toast"><span>Status set to Replied</span><span class="u">Undo</span></div></div></div>`;
// screen 5 job
const s5=`<div class="s d">${head('Jobs','JOB-0107 · Kevin Brooks','Water heater install','sched','Today 2:00 – 4:00 PM · Encino')}${tabs(['Overview','Checklist','Photos','Files'])}
<div class="h">Access notes</div><div class="grp pin"><div class="r"><span class="ri w">${ic('key')}</span><div class="f1">Gate code <b>4471#</b><div class="sub">Dog in backyard — keep side gate closed. Heater is in the garage.</div></div></div></div>
<div class="h">Next visit</div><div class="grp"><div class="r"><div class="f1">Today, 2:00 – 4:00 PM<div class="sub">16830 Ventura Blvd, Encino · 24 min drive</div></div></div></div>
<div class="h">Crew</div><div class="grp"><div class="r"><span class="av">AP</span><div class="f1">Alex Petrov<div class="sub">Lead tech</div></div></div><div class="r"><span class="av b2">MD</span><div class="f1">Marco Diaz<div class="sub">Helper</div></div></div></div>
<div class="h">Checklist</div><div class="grp"><div class="r"><div class="f1">0 of 6 done<div class="pg"><div style="width:4%"></div></div></div>${ic('fwd','mu')}</div></div></div>
${bar('Leave by 1:25 PM · 24 min drive','On my way')}</div>`;
// screen 6 invoice
const s6=`<div class="s d">${head('Invoices','INV-0019 · Sarah Mitchell','Gutter replacement','overdue','$1,840.00 due · 12 days late')}${seg(['Lines','Payments','Activity'])}
<div class="grp mt">${[['Seamless gutters, 140 ft','$1,260.00'],['Downspouts × 4','$340.00'],['Old gutter removal & haul-away','$240.00']].map(([a,b])=>`<div class="r"><span class="f1">${a}</span><span class="num">${b}</span></div>`).join('')}</div>
<div class="grp mt"><div class="r"><span class="sub f1">Total</span><span class="num">$1,840.00</span></div><div class="r"><span class="sub f1">Paid</span><span class="num">$0.00</span></div><div class="r"><b class="f1">Balance due</b><b class="num c-bad">$1,840.00</b></div></div>
<div class="h">Reminders</div><div class="grp"><div class="r"><div class="f1">Sent Dec 13 by text<div class="sub">Not opened</div></div></div></div></div>
${bar('Due Dec 6 · last reminder 5 days ago','Remind Sarah')}</div>`;
// screen 7 client
const s7=`<div class="s d">${head('Clients','CLI-0031','Sarah Mitchell','active','Client since 2023 · 4 jobs')}${tabs(['Overview','Jobs','Estimates','Invoices'+un(1),'Files'])}
<div class="h">Money · ${ic('lock','tiny')} only you see this</div><div class="grp"><div class="r"><span class="f1">Balance owed</span><b class="num c-bad">$1,840.00</b></div><div class="r"><span class="f1 sub">Lifetime</span><span class="num">$9,420.00</span></div><div class="r"><span class="f1 sub">Profit</span><span class="num">$3,310.00 · 35 %</span></div></div>
<div class="h">Coming up</div><div class="grp"><div class="r"><span class="ri">${ic('cal')}</span><div class="f1">Gutter cleaning<div class="sub">Jan 8, 9:00 AM · Sherman Oaks</div></div></div></div>
<div class="h">Recent</div><div class="grp"><div class="r"><span class="ri">${ic('send')}</span><div class="f1">Water heater estimate<div class="sub">EST-0042 · $2,680.00</div></div><span class="word c-warn">Sent</span></div><div class="r"><span class="ri">${ic('dollar')}</span><div class="f1">Gutter replacement<div class="sub">INV-0019 · $1,840.00</div></div><span class="word c-bad">Overdue</span></div></div></div>
${bar('1 invoice overdue · 12 days','Collect $1,840')}</div>`;
// screen 8 list
const lrow=(ini,n,s,k,t,u,cls='')=>{const [c,,w]=ST[k];return `<div class="r lr"><span class="av ${cls}">${ini}</span><div class="f1"><div class="ln1"><span>${n}</span><span class="sub sm">${t}</span></div><div class="ln2"><span class="sub el">${s}</span>${u?un(u):''}</div><span class="word c-${c}">${w}</span></div></div>`};
const s8=`<div class="s d">${sbar}<div class="p"><div class="lh"><span class="lt">Leads</span><span class="ib y">${ic('plus')}</span></div>
<div class="fld">${ic('search')}<span>Search name, phone, address</span></div>
<div class="frow"><div class="fin"><span class="fb">${ic('sort')}</span><span class="on">All <i>24</i></span><span>New <i>3</i></span><span>Replied <i>5</i></span><span>Booked <i>4</i></span><span>Estimate sent</span></div></div>
<div class="grp mt">${lrow('KB','Kevin Brooks','Water heater replacement · Encino','new','4 min',1)}${lrow('SM','Sarah Mitchell','Gutter replacement · Sherman Oaks','esent','3 d',0,'b2')}${lrow('DO','Daniel Ortiz','Tankless conversion · Van Nuys','booked','Today',0,'b3')}${lrow('PS','Priya Shah','Gutter guards · Studio City','replied','1 h',2,'b4')}${lrow('TR','Tom Reilly','Water heater flush · Tarzana','lost','Dec 12',0,'b5')}</div></div>
<div class="tbar">${[['home','Today'],['users','Leads'],['brief','Jobs'],['dollar','Money'],['grid','More']].map(([i,l],k)=>`<div class="${k==1?'on':''}">${ic(i)}${l}</div>`).join('')}</div></div>`;
const cap=(t)=>`<div class="cap">${t}</div>`;
const ph=(c,s)=>`<div class="ph">${cap(c)}${s}</div>`;
const S1=[ph('1. Новый лид. Адреса и телефона на карточке нет — внизу Call, Text, Route и жёлтая «Book visit».',lead('d')),
ph('2. Нажали на имя — шторка: у каждого номера свои Text и Call, у каждого адреса свой Route.',s2),
ph('3. Нажали на статус — меню поверх карточки. Любой статус вручную, после смены 5 с на «Undo».',s3),
ph('4. Смета отправлена, клиент открыл её 2 раза. Главная кнопка — «Remind Sarah».',est('d')),
ph('5. Работа, визит сегодня. Код ворот и собака закреплены сверху. Главная — «On my way».',s5)];
const S2=[ph('6. Счёт просрочен: красный статус, долг выделен. Главная — «Remind Sarah».',s6),
ph('7. Клиент с долгом: деньги видит только владелец, главная — «Collect $1,840».',s7),
ph('8. Список лидов: поиск и фильтры одной высоты 36, квадратные. Статус — цветное слово справа.',s8),
ph('9. Новый лид, светлая тема — тот же шаблон.',lead('l')),
ph('10. Смета отправлена, светлая тема.',est('l'))];
// parts
const parts=(cls,nm)=>`<div class="pp ${cls}"><div class="pt">${nm}</div>
<div class="prow"><span class="pl">Buttons 52/44 · r12</span><span class="mb w160">Book visit</span><span class="btn">Save draft</span><span class="btn gh">Cancel</span><span class="ib">${ic('ph')}</span><span class="sb">${ic('nav')}Route</span></div>
<div class="prow"><span class="pl">Field · search r12</span><div class="fl"><label>Phone</label><div class="fld v">(818) 555-0142</div></div><div class="fld w220">${ic('search')}<span>Search</span></div></div>
<div class="prow"><span class="pl">Chips 36 · r8</span><div class="fin"><span class="on">All <i>24</i></span><span>New <i>3</i></span><span>Booked</span></div></div>
<div class="prow"><span class="pl">Tabs · segmented r8</span><div class="tin"><span class="on">Overview</span><span>Chat${un(1)}</span><span>Files</span></div><div class="seg w240"><span class="on">Lines</span><span>Activity</span><span>Files</span></div></div>
<div class="prow"><span class="pl">Status badges r8</span>${badge('new')}${badge('booked')}${badge('esent')}${badge('overdue')}</div>
<div class="prow"><span class="pl">Status word on surf</span><div class="grp inl"><span class="word c-info">New</span><span class="word c-ok">Booked</span><span class="word c-warn">Estimate sent</span><span class="word c-bad">Overdue</span></div></div>
<div class="prow"><span class="pl">Switch · check · radio</span><span class="sw on"></span><span class="sw"></span><span class="cb on">${ic('check')}</span><span class="cb"></span><span class="rd on"></span><span class="rd"></span><span class="done">${ic('check')}</span></div>
<div class="prow"><span class="pl">Stepper · avatar · dot · count</span><div class="stp"><span>${ic('minus')}</span><b>2</b><span>${ic('plus')}</span></div><span class="av">KB</span><span class="sdot c-ok"></span><span class="sdot c-bad"></span>${un(3)}<div class="toast w260"><span>Status set to Lost</span><span class="u">Undo</span></div></div></div>`;
const tbl=`<table class="ct"><tr><th>Theme</th><th>Status</th><th>Icon / dot</th><th>Word in badge (on-token)</th><th>Badge fill (composited)</th><th>Word in badge : fill</th><th>Same badge on card surf</th><th>Plain word : surf</th></tr>
${['dark','light'].flatMap(t=>['ok','info','warn','bad'].map(k=>{const v=C[t][k];return `<tr><td>${t}</td><td>${k}</td><td><i class="sw2" style="background:${v.col}"></i>${v.col}</td><td><i class="sw2" style="background:${v.on}"></i>${v.on}</td><td><i class="sw2" style="background:${v.fill}"></i>${v.fill}</td><td><b>${v.badge}</b></td><td>${v.badgeOnSurf}</td><td><b>${v.plainSurf}</b></td></tr>`})).join('')}</table>
<div class="tn">WCAG 2.x, AA needs ≥ 4.5 : 1 for 14–15 px text. Fill = status colour at 22 % (dark) / 15 % (light) over the screen background (#26282C / #D6D7D1). Plain words are placed only on card surface (#303237 / #E3E4DE); light «bad» on bare background would be 4.46, so it is never used there.</div>`;
const css=fs.readFileSync('style.css','utf8');
const html=`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
<section id="p1"><div class="row5">${S1.join('')}</div></section>
<section id="p2"><div class="row5">${S2.join('')}</div></section>
<section id="p3"><div class="cap big">Компоненты: всё, что нажимается и тянется — квадратное со скруглением 12 (кнопки, поля) или 8 (чипы, вкладки, статусы). Круглые остались только аватар, точка, счётчик, радио и системный переключатель.</div><div class="parts">${parts('d','Dark')}${parts('l','Light')}</div>${tbl}</section>
</body></html>`;
fs.writeFileSync('final.html',html);
