import {themes,drawing,drawSign,motion as MO} from "@octo/design-tokens";
import {icons} from "../../mt/packages/design-tokens/src/icons.ts";
import PH from "./photo.jpg";
import {TRUE} from "./truth.cjs";
const $=i=>document.getElementById(i),D=Math.PI/180,FT=10;// 10 единиц чертежа = 1 ft
const hyp=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),f1=n=>Math.round(n*10)/10,cl=(x,a,b)=>Math.min(b,Math.max(a,x));
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k],unit=(a,b)=>{const l=hyp(a,b)||1;return[(b[0]-a[0])/l,(b[1]-a[1])/l]},ang=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0]),dir=a=>[Math.cos(a),Math.sin(a)];
const isect=(p,u,q,w,min=.3)=>{const det=u[0]*w[1]-u[1]*w[0];if(Math.abs(det)<min)return null;const s=((q[0]-p[0])*w[1]-(q[1]-p[1])*w[0])/det;return add(p,u,s)};
const proj=(p,a,b)=>{const d=sub(b,a),l=d[0]*d[0]+d[1]*d[1]||1,t=cl(((p[0]-a[0])*d[0]+(p[1]-a[1])*d[1])/l,0,1),q=add(a,d,t);return{t,q,d:hyp(p,q)}};
const cv=$("cv");$("ph").src=$("lp").src=PH;
let theme="dark",T;const setTheme=t=>{theme=t;T=themes[t];const s=document.documentElement.style;for(const[k,x]of Object.entries({page:T.page,bg:T.bg,ink:T.ink,mut:T.mut,surf:T.surf,surf3:T.surf3,card:T.ovSolid,in:T.in,bd:T.bd,bdf:T.bdField,acc:T.acc,onacc:T.onAcc,edge:T.accEdge,acct:T.accText,warn:T.status.warn.text,bad:T.status.bad.text,ok:T.status.ok.text,info:T.status.info.text}))s.setProperty("--"+k,x);s.colorScheme=t};
const ic=(n,s=24)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[n]}"/></svg>`;
const buzz=n=>{try{navigator.vibrate?.(n)}catch{}};
// --- состояние: линии {id,st,closed,p,ds:[{i,t}]}; cur — линия, которую ведут точками
let S={lines:[],cur:null},past=[],next=[],bg="photo",mode="pts",tool="line",story=1,sel=null,fold=null,kind={line:"xsK",ds:"dsRect"},snap=null,flash=null,note="",noteT=0,taps=0,uid=1,told={};
let HB=64,WHO=["Kevin Brooks","1420 Oak St"];const wide=()=>document.body.classList.contains("wide");let dim=1,sheetOpen=false,saving=false,liveBox=null,linked=false,net=true,est=null,colorOk=false,kept=new Set(),seen=false,menuOpen=false,noteBtn=null,rest=null,quiet=0,undoNote=false,listOpen=false,lastTap=null,labs=[];// rest — конец только что законченной линии; quiet — второе из двух быстрых нажатий не слышим
const L=id=>S.lines.find(l=>l.id===id),cur=()=>S.cur?L(S.cur):null,segs=l=>l.closed?l.p.length:l.p.length-1,A=(l,i)=>l.p[i],Bp=(l,i)=>l.p[(i+1)%l.p.length];
const isEnd=(l,i)=>!l.closed&&(i===0||i===l.p.length-1);
const step=f=>{note="";undoNote=false;past.push(JSON.stringify(S));next=[];f();tidy()};
const tidy=()=>{S.lines=S.lines.filter(l=>l.p.length>1||l.id===S.cur);if(!cur()||cur().closed)S.cur=null;if(sel&&!alive(sel))sel=null};
const alive=s=>{const l=L(s.l);return l&&(s.k==="v"?s.i<l.p.length:s.k==="s"?s.i<segs(l):s.k==="d"?s.i<l.ds.length:true)};
// правка, меняющая счёт точек: downspout остаются на своих местах
const reshape=(ls,f)=>{const at=ls.flatMap(l=>l.ds.map(d=>dsAt(l,d)));ls.forEach(l=>l.ds=[]);const out=f();for(const p of at){let b=null;for(const l of out)for(let i=0;i<segs(l);i++){const q=proj(p,A(l,i),Bp(l,i));if(q.d<3*FT&&(!b||q.d<b.d))b={...q,l,i}}if(b)b.l.ds.push({i:b.i,t:b.t})}};
const dsAt=(l,d)=>add(A(l,d.i),sub(Bp(l,d.i),A(l,d.i)),d.t);
const ft=n=>{const i=Math.round(n/FT*12);return`${Math.floor(i/12)}′${i%12?` ${i%12}″`:""}`},total=()=>S.lines.reduce((s,l)=>{for(let i=0;i<segs(l);i++)s+=hyp(A(l,i),Bp(l,i));return s},0);
const say=(t,ms=2600,un=false)=>{note=t;undoNote=un;clearTimeout(noteT);noteT=setTimeout(()=>{note="";undoNote=false;plate()},ms);plate()},sayUndo=t=>{noteBtn=["Вернуть",()=>undo()];say(t,5000,true)},link=()=>{linked=true;menuOpen=false;ui()};
const blink=s=>{flash={s,t:performance.now()};draw()};
// --- вид: точка чертежа под прицелом, масштаб, поворот; прицел — середина свободной части холста
let v={c:[300,610],k:.66,r:0},W=390,H=780,C=[195,360],anim=0,TOP=116,BOT=176;
const rot=(p,r)=>{const a=Math.cos(r),b=Math.sin(r);return[p[0]*a-p[1]*b,p[0]*b+p[1]*a]};
const AIM_Y=.38;const scr=p=>add(C,rot(sub(p,v.c),v.r),v.k),pho=s=>add(v.c,rot(sub(s,C),-v.r),1/v.k);
const KMIN=.2,KMAX=6,hold=()=>{v.k=cl(v.k,KMIN,KMAX);const m=bg==="photo"?0:-3000;v.c=[cl(v.c[0],m,850-m),cl(v.c[1],m,1100-m)]};
const fitTo=(P,m=60)=>{const q=P.map(p=>rot(p,v.r)),x=q.map(p=>p[0]),y=q.map(p=>p[1]),a=Math.min(...x),b=Math.max(...x),c=Math.min(...y),d=Math.max(...y);const k=cl(Math.min((W-2*m)/Math.max(b-a,60),(H-TOP-BOT-2*m+20)/Math.max(d-c,60)),KMIN,2.4);return{c:rot([(a+b)/2,(c+d)/2-((TOP+H-BOT)/2-C[1])/k],-v.r),k,r:v.r}};
const whole=()=>fitTo(S.lines.length&&S.lines.some(l=>l.p.length>1)?S.lines.flatMap(l=>l.p):bg==="photo"?TRUE:[[120,400],[620,860]]);
const fly=(to,ms=260,then)=>{cancelAnimationFrame(anim);if(matchMedia("(prefers-reduced-motion:reduce)").matches)ms=0;const a={...v,c:[...v.c]},t0=performance.now();let dr=((to.r??a.r)-a.r)%(2*Math.PI);if(dr>Math.PI)dr-=2*Math.PI;if(dr<-Math.PI)dr+=2*Math.PI;const st=t=>{const q=ms?cl((t-t0)/ms,0,1):1,e=1-(1-q)**3;v={c:add(a.c,sub(to.c,a.c),e),k:a.k*((to.k??a.k)/a.k)**e,r:a.r+dr*e};draw();if(q<1)anim=requestAnimationFrame(st);else{anim=0;then?.()}};anim=requestAnimationFrame(st)};
// --- магнит прицела
const ENDS=18,NEAR=12;
const baseDir=c=>{const n=c.p.length;if(n>1)return{a:ang(c.p[n-2],c.p[n-1]),tol:3.5,prev:true};let b=null;for(const l of S.lines)if(l!==c)for(let i=0;i<segs(l);i++){const d=proj(c.p[0],A(l,i),Bp(l,i)).d;if(!b||d<b.d)b={d,a:ang(A(l,i),Bp(l,i))}}return b?{a:b.a,tol:2.5}:bg==="photo"?null:{a:0,tol:3.5}};
const stands=p=>S.lines.some(l=>l.ds.some(d=>hyp(dsAt(l,d),p)<FT));
function aimSnap(){const p=v.c,px=1/v.k,c=cur(),n=c?.p.length||0;let b=null;
 if(tool==="ds"){for(const l of S.lines)for(let i=0;i<segs(l);i++){const q=proj(p,A(l,i),Bp(l,i));if(q.d<44*px&&(!b||q.d<b.d))b={d:q.d,p:q.q,kind:"ds",l:l.id,i,t:q.t}}if(b)b.there=stands(b.p);return b}
 const near=(e,r,o)=>{const d=hyp(e,p);if(d<r*px&&(!b||d<b.d))b={d,p:[...e],...o}};
 if(n>2)near(c.p[0],ENDS,{kind:"close"});
 if(rest&&hyp(rest,p)*v.k>ENDS)rest=null;
 for(const l of S.lines)if(l!==c&&!l.closed&&l.st===(c?c.st:story)&&!(rest&&hyp(l.p[0],rest)*hyp(l.p.at(-1),rest)<1))  {near(l.p[0],ENDS,{kind:c?"join":"cont",l:l.id,head:true});near(l.p[l.p.length-1],ENDS,{kind:c?"join":"cont",l:l.id,head:false})}
 if(b)return b;
 for(const l of S.lines)l.p.forEach((e,i)=>{if(l!==c||i<n-1)near(e,NEAR,{kind:"vert"})});if(b)return b;
 const from=c?.p[n-1];let g=null;
 if(from){const len=hyp(from,p),base=baseDir(c);if(len>24*px&&base){const a=ang(from,p),m=Math.round((a-base.a)/(45*D)),w=base.a+m*45*D,df=Math.abs(Math.atan2(Math.sin(a-w),Math.cos(a-w))),off=Math.sin(df)*len;
  if(df<base.tol*D*(m%2?.6:1)&&off<NEAR*px){const u=dir(w);let q=add(from,u,(p[0]-from[0])*u[0]+(p[1]-from[1])*u[1]),lined=false;
   if(n>2){const f=c.p[0],w0=ang(f,c.p[1]);for(const k of[90,0,45,135]){const x=isect(from,u,f,dir(w0+k*D));if(x&&hyp(x,q)<9*px&&hyp(x,from)>20*px){q=x;lined=true;break}}}
   const turn=Math.abs(m%8);g={kind:"ang",p:q,u,prev:!!base.prev,deg:base.prev?180-45*Math.min(turn,8-turn):null,lined}}}}
 let s=null;for(const l of S.lines)if(l!==c)for(let i=0;i<segs(l);i++){const q=proj(p,A(l,i),Bp(l,i));if(q.d<NEAR*px&&(!s||q.d<s.d))s={...q,a:A(l,i),b:Bp(l,i)}}
 if(s){const x=g&&isect(from,g.u,s.a,unit(s.a,s.b));return x&&hyp(x,p)<NEAR*1.4*px?{...g,p:x,lined:false,on:true}:{kind:"on",on:true,p:s.q}}
 if(bg!=="photo"&&from&&!g?.lined){const q=g?.p||p,len=Math.max(1,Math.round(hyp(from,q)/FT))*FT;return{...(g||{kind:"ft"}),p:add(from,unit(from,q),len)}}
 return g}
const aiming=()=>mode==="pts"&&tool!=="view",target=()=>snap?.p||v.c;
// --- рисунок
const onPh=()=>bg==="photo",DT=()=>onPh()?themes.dark:T,edge=()=>onPh()?"#000":T.bg,inkc=()=>onPh()?"#fff":T.drawing.node;
const P=(a,b)=>`M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`,st=(d,c,w,x="")=>`<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const lineD=l=>"M"+l.p.map(p=>scr(p).map(f1).join(" ")).join("L")+(l.closed?"Z":"");
const LW=()=>onPh()?5.5:4.5;const AIM={ring:11,r0:5,r1:16,w:1,dot:1.25};
const aim=(x,y)=>{const a=T.drawing.photoAim,d=[[1,0],[-1,0],[0,1],[0,-1]].map(([p,q])=>`M${x+p*AIM.r0} ${y+q*AIM.r0}L${x+p*AIM.r1} ${y+q*AIM.r1}`).join("");return[[a.shade,1.5,1],[a.edge,1,1],[a.mark,0,1]].map(([c,e,o])=>`<g opacity="${o}"><path d="${d}" stroke="${c}" stroke-width="${AIM.w+2*e}"/><circle cx="${x}" cy="${y}" r="${AIM.ring}" stroke="${c}" stroke-width="${AIM.w+2*e}"/><circle cx="${x}" cy="${y}" r="${AIM.dot+e}" fill="${c}"/></g>`).join("")};
const dash=(a,b)=>st(P(a,b),edge(),2.5,'opacity=".45"')+st(P(a,b),inkc(),1.2,'stroke-dasharray="5 5"');
const square=(p,a,b)=>{const m=add([0,0],unit(p,a),12),n=add([0,0],unit(p,b),12),x=add(p,m),y=add(x,n),z=add(p,n),d=`M${f1(x[0])} ${f1(x[1])}L${f1(y[0])} ${f1(y[1])}L${f1(z[0])} ${f1(z[1])}`;return st(d,edge(),3.5)+st(d,inkc(),1.5)};
let busy=[];const free=(x,y,w,h)=>!busy.some(b=>Math.abs(b[0]-x)<(b[2]+w)/2&&Math.abs(b[1]-y)<(b[3]+h)/2);
const tag=(x,y,t,big)=>{const h=big?28:20,w=t.length*(big?8.3:7.1)+(big?18:10);return{w,h,s:`<rect x="${f1(x-w/2)}" y="${f1(y-h/2)}" width="${f1(w)}" height="${h}" rx="${big?8:4}" fill="${big?T.toast:DT().bg}" fill-opacity="${big?1:.86}"/><text x="${f1(x)}" y="${f1(y+(big?5.4:4.6))}" text-anchor="middle" font-size="${big?15:13}" font-weight="600" fill="${big?T.onToast:DT().ink}">${t}</text>`}};
const clip=(a,b)=>{let t0=0,t1=1;const d=sub(b,a);for(const[i,lo,hi]of[[0,24,W-24],[1,TOP+8,H-BOT-4]]){if(Math.abs(d[i])<1e-6){if(a[i]<lo||a[i]>hi)return null;continue}let u=(lo-a[i])/d[i],w=(hi-a[i])/d[i];if(u>w)[u,w]=[w,u];t0=Math.max(t0,u);t1=Math.min(t1,w)}return t1>t0?[add(a,d,t0),add(a,d,t1)]:null};
let SG=[];const crosses=(x,y,w,h,own)=>SG.some(([a,b])=>{if(a===own[0]&&b===own[1])return false;const u=scr(a),z=scr(b),d=sub(z,u);let t0=0,t1=1;for(const[i,lo,hi]of[[0,x-w/2-1,x+w/2+1],[1,y-h/2-1,y+h/2+1]]){if(Math.abs(d[i])<1e-6){if(u[i]<lo||u[i]>hi)return false;continue}let p=(lo-u[i])/d[i],q=(hi-u[i])/d[i];if(p>q)[p,q]=[q,p];t0=Math.max(t0,p);t1=Math.min(t1,q)}return t1>t0});
// длина стоит снаружи; задевает линию или другую длину — на другую сторону или вдоль своей стороны
function label(s){const{a,b,n:nw,must}=s,t=ft(hyp(a,b)),sa=scr(a),sb=scr(b);if(hyp(sa,sb)<20&&!must)return"";const q=clip(sa,sb);if(!q)return"";const n=rot(nw,v.r),z=tag(0,0,t),o=(onPh()?10:9)+Math.abs(n[0])*z.w/2+Math.abs(n[1])*z.h/2;
 for(const k of[1,-1])for(const g of[0,7])for(const e of[.5,.3,.7]){const m=add(q[0],sub(q[1],q[0]),e),x=m[0]+n[0]*(o+g)*k,y=m[1]+n[1]*(o+g)*k,lim=z.w/2+4;if(x<lim||x>W-lim||!free(x,y,z.w+2,z.h+2)||crosses(x,y,z.w,z.h,[a,b]))continue;busy.push([x,y,z.w,z.h]);if(s.l)labs.push({x,y,w:z.w,h:z.h,l:s.l,i:s.i});return tag(x,y,t).s}return""}
const inside=(p,P)=>{let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++)if((P[i][1]>p[1])!==(P[j][1]>p[1])&&p[0]<(P[j][0]-P[i][0])*(p[1]-P[i][1])/(P[j][1]-P[i][1])+P[i][0])c=!c;return c};
const boxMid=P=>{const x=P.map(p=>p[0]),y=P.map(p=>p[1]);return[(Math.min(...x)+Math.max(...x))/2,(Math.min(...y)+Math.max(...y))/2]};
const isSel=(k,l,i)=>sel&&sel.k===k&&sel.l===l.id&&(k==="l"||sel.i===i);
function shape(s){// где лежит выбранное: путь ровно по нему
 const l=L(s.l);if(!l)return null;if(s.k==="l")return{d:lineD(l)};if(s.k==="s")return{d:P(scr(A(l,s.i)),scr(Bp(l,s.i)))};return{c:scr(s.k==="v"?l.p[s.i]:dsAt(l,l.ds[s.i]))}}
function scene(labels){let o="";busy=[];const sty=l=>DT().drawing.story[l.st-1],hand=mode==="hand"&&tool!=="view";
 if(flash){const q=(performance.now()-flash.t)/drawSign.pickFlashMs,z=q<1&&alive(flash.s)&&shape(flash.s);if(!z)flash=null;else{const op=Math.sin(q*Math.PI)*.95,c=T.drawing.pickFlash;o+=`<g opacity="${f1(op*10)/10}">`+(z.d?st(z.d,c.edge,15)+st(z.d,c.mark,13):`<circle cx="${z.c[0]}" cy="${z.c[1]}" r="14" fill="${c.edge}"/><circle cx="${z.c[0]}" cy="${z.c[1]}" r="13" fill="${c.mark}"/>`)+"</g>"}}
 for(const l of S.lines)if(l.p.length>1){const d=lineD(l);if(isSel("l",l))o+=st(d,inkc(),8,'opacity=".9"');o+=st(d,edge(),LW())+st(d,sty(l),2.5)}
 if(sel?.k==="s"){const l=L(sel.l),d=P(scr(A(l,sel.i)),scr(Bp(l,sel.i)));o+=st(d,inkc(),8,'opacity=".9"')+st(d,edge(),5.5)+st(d,sty(l),4)}
 for(const l of S.lines){const n=l.p.length;
  if(!l.closed&&n>1)for(const[i,j]of[[0,1],[n-1,n-2]])if((l.id!==S.cur||i===0||!aiming())&&!(l.nc||[])[i?1:0]){const p=scr(l.p[i]),u=unit(p,scr(l.p[j])),w=[-u[1]*7,u[0]*7];o+=st(P(add(p,w),add(p,w,-1)),edge(),5.8)+st(P(add(p,w),add(p,w,-1)),sty(l),2.8)}
  l.p.forEach((q,i)=>{const[x,y]=scr(q).map(f1);if(isSel("v",l,i))o+=`<circle cx="${x}" cy="${y}" r="13" stroke="${edge()}" stroke-width="5" opacity=".7"/><circle cx="${x}" cy="${y}" r="13" stroke="${inkc()}" stroke-width="2.5"/>`;
   o+=hand?`<rect x="${x-5}" y="${y-5}" width="10" height="10" rx="3" fill="${inkc()}" stroke="${edge()}" stroke-width="1.5"/>`:`<circle cx="${x}" cy="${y}" r="3.5" fill="${sty(l)}" stroke="${edge()}"/>`});
  l.ds.forEach((d,i)=>{const[x,y]=scr(dsAt(l,d)).map(f1);if(isSel("d",l,i))o+=`<circle cx="${x}" cy="${y}" r="14" stroke="${inkc()}" stroke-width="2.5"/>`;o+=`<rect x="${x-6}" y="${y-6}" width="12" height="12" rx="2" fill="${DT().drawing.part.ds}" stroke="${edge()}" stroke-width="1.5"/>`})}
 let live="";if(labels)liveBox=null;
 if(aiming()){const c=cur(),n=c?.p.length||0,t=target(),ts=scr(t),on=snap&&["close","join","cont","vert","on"].includes(snap.kind)||snap?.on;
  if(tool==="line"&&n){const f=scr(c.p[n-1]);if(hyp(f,ts)>3){if(snap?.kind==="ang"){const u=unit(f,ts);o+=dash(snap.prev||snap.deg==null?add(f,u,-60):f,add(ts,u,220))}
    if(snap?.lined)o+=dash(ts,scr(c.p[0]));o+=st(P(f,ts),edge(),LW())+st(P(f,ts),sty(c),2.5);if(snap?.deg===90)o+=square(f,scr(c.p[n-2]),ts)}
   if(labels&&hyp(f,ts)>14){const txt=ft(hyp(c.p[n-1],t))+(snap?.deg&&snap.deg!==180?` · ${snap.deg}°`:""),below=f[1]<=C[1]+8,z=tag(C[0],C[1]+(below?42:-42),txt,true);busy.push([C[0],C[1]+(below?42:-42),z.w,z.h]);live=z.s;liveBox=[C[0],C[1]+(below?42:-42),z.w,z.h]}}
  busy.push([C[0],C[1],36,36]);
  if(on)o+=`<circle cx="${f1(ts[0])}" cy="${f1(ts[1])}" r="7.5" fill="${inkc()}" stroke="${edge()}" stroke-width="1.5"/>`;if(snap?.kind==="ds")o+=`<rect x="${f1(ts[0]-7)}" y="${f1(ts[1]-7)}" width="14" height="14" rx="2" fill="${DT().drawing.part.ds}" stroke="${edge()}" stroke-width="1.5"/>`}
 if(drag?.guide)for(const g of drag.guide)o+=dash(add(scr(g.a),unit(scr(g.a),scr(g.b)),-40),add(scr(g.b),unit(scr(g.a),scr(g.b)),120));
 if(drag?.sq){const q=drag.sq;o+=square(scr(q[0]),scr(q[1]),scr(q[2]))}
 if(drag?.stroke)o+=st(P(scr(drag.stroke.a),scr(drag.stroke.b)),DT().drawing.story[story-1],4);
 if(labels){labs=[];const open=S.lines.filter(l=>!l.closed&&l.p.length>1).flatMap(l=>l.p),oc=open.length?boxMid(open):null,c=aiming()&&tool==="line"&&cur();SG=S.lines.flatMap(l=>Array.from({length:segs(l)},(_,i)=>[A(l,i),Bp(l,i)]));if(c)SG.push([c.p.at(-1),target()]);if(drag?.stroke)SG.push([drag.stroke.a,drag.stroke.b]);
  const side=(a,b,l)=>{const u=unit(a,b),m=add(a,sub(b,a),.5);let n=[-u[1],u[0]];const d=l?.closed?(inside(add(m,n,2),l.p)?-1:1):oc?(m[0]-oc[0])*n[0]+(m[1]-oc[1])*n[1]:0;if(d<-1||Math.abs(d)<=1&&!l?.closed&&(n[1]>0||n[1]===0&&n[0]>0))n=[-n[0],-n[1]];return n};
  const all=S.lines.flatMap(l=>Array.from({length:segs(l)},(_,i)=>({a:A(l,i),b:Bp(l,i),l:l.id,i,n:side(A(l,i),Bp(l,i),l),must:isSel("s",l,i)}))).sort((x,y)=>y.must-x.must||hyp(x.a,x.b)-hyp(y.a,y.b));if(drag?.stroke)all.unshift({...drag.stroke,n:side(drag.stroke.a,drag.stroke.b),must:true});for(const s of all)o+=label(s)}
 return o+live}
const grid=()=>{let o="";const s=v.k*FT,stp=s*5>22?5:25,R=Math.hypot(W,H)/v.k,g=stp*FT;const a=Math.floor((v.c[0]-R)/g),b=Math.ceil((v.c[0]+R)/g),c=Math.floor((v.c[1]-R)/g),d=Math.ceil((v.c[1]+R)/g);let m="",n="";for(let i=a;i<=b;i++){const q=P(scr([i*g,c*g]),scr([i*g,d*g]));i*stp%25?m+=q:n+=q}for(let i=c;i<=d;i++){const q=P(scr([a*g,i*g]),scr([b*g,i*g]));i*stp%25?m+=q:n+=q}return st(m,T.ink,1,'opacity=".07"')+st(n,T.ink,1,'opacity=".15"')};
const imgAt=(el,o)=>el.style.transform=`translate(${o[0]}px,${o[1]}px) rotate(${v.r}rad) scale(${v.k}) translate(${-v.c[0]}px,${-v.c[1]}px)`;
let wasKey="";
function draw(){W=cv.clientWidth;H=cv.clientHeight;HB=$("head").offsetTop+$("head").offsetHeight+12;TOP=HB+Math.max(40,$("plate").offsetHeight)+8+(net?0:$("net").offsetHeight+8);BOT=H-($("tools").getBoundingClientRect().top-cv.getBoundingClientRect().top)+60;C=[W/2,Math.round(HB+(H-BOT-HB)*AIM_Y)];hold();snap=aiming()?aimSnap():null;
 $("ph").hidden=!onPh();$("ph").style.opacity=dim;imgAt($("ph"),C);
 $("ov").innerHTML=(onPh()?"":grid())+scene(true)+(aiming()?aim(C[0],C[1]):"");
 const lp=$("loupe"),z=drag&&drag.k==="v"&&drag.go&&onPh();lp.hidden=!z;if(z){const o={v:{...v},C},p=L(drag.l).p[drag.i],s=scr(p);lp.style.left=cl(s[0]-60,12,W-132)+"px";lp.style.top=(s[1]-164>TOP-50?s[1]-164:s[1]+44)+"px";v={...v,c:p,k:v.k*2.5};C=[60,60];imgAt($("lp"),C);$("lo").innerHTML=scene(false)+aim(60,60);v=o.v;C=o.C}
 const k=snap&&snap.kind!=="ft"?snap.kind+(snap.deg??"")+(snap.lined?"l":"")+(snap.on?"o":""):"";if(k!==wasKey){if(k&&fingers.size)buzz(8);wasKey=k}
 const g=$("go");
 if(g){const[t,off]=goWord();if(g.textContent!==t)g.textContent=t;g.disabled=off}
 const turned=Math.abs(Math.atan2(Math.sin(v.r),Math.cos(v.r)))>.5*D,n=$("north");if(n){n.hidden=!turned;n.firstChild.style.transform=`rotate(${v.r}rad)`}
 if(!n)return;const w=whole(),away=S.lines.length>0&&(w.k>v.k*1.8||S.lines.some(l=>l.p.some(p=>{const q=scr(p);return q[0]<4||q[0]>W-4||q[1]<TOP-40||q[1]>H-BOT+50})));$("fit").hidden=!away;if(!fingers.size)floAt();
 if(flash)requestAnimationFrame(()=>anim||draw())}
// «весь рисунок» и компас — над нижним блоком, 8; лёг бы на масштаб фото — с другой стороны
const floAt=()=>{const f=$("flo"),R=cv.getBoundingClientRect(),b=R.bottom-document.querySelector(".bot").getBoundingClientRect().top+8,w=f.offsetWidth||40;if(!document.body.classList.contains("wide"))f.style.bottom=b+"px";const y1=R.height-(document.body.classList.contains("wide")?14:b),y0=y1-40,P=[[455,1012],[795,1012],[795,1074],[455,1074]].map(scr),X=P.map(p=>p[0]),Y=P.map(p=>p[1]),on=(a,c)=>onPh()&&Math.min(...X)<c&&Math.max(...X)>a&&Math.min(...Y)<y1&&Math.max(...Y)>y0,left=on(W-12-w,W-12)&&!on(12,12+w);f.style.left=left?"12px":"auto";f.style.right=left?"auto":"12px"};
const goWord=()=>tool==="ds"?[snap?.there?"Уже стоит":"Поставить downspout",!snap||snap.there]:[snap?.kind==="close"?"Замкнуть":snap?.kind==="join"?"Соединить":snap?.kind==="cont"?"Продолжить линию":cur()||!S.lines.length?"Поставить точку":"Новая линия",false];
// --- части экрана
const on=(id,f)=>{const e=$(id);if(e)e.onclick=ev=>{ev.preventDefault();taps++;f()}},same=()=>say("Как сейчас в приложении");
const seg=(el,list,val,f)=>{el.innerHTML=list.map(([k,t])=>`<button data-k="${k}" aria-pressed="${k===val}">${t}</button>`).join("");el.querySelectorAll("button").forEach(b=>b.onclick=()=>{taps++;f(b.dataset.k)})};
const lines=n=>{const a=n%10,b=n%100;return`${n} ${a===1&&b!==11?"линия":a>1&&a<5&&(b<12||b>14)?"линии":"линий"}`};
const dry=()=>S.lines.filter(l=>l.id!==S.cur&&l.p.length>1&&!l.ds.length&&!kept.has(l.id)),checksN=()=>dry().length;let chkOpen=false;
const real=()=>S.lines.filter(l=>l.p.length>1),lenOf=l=>{let n=0;for(let i=0;i<segs(l);i++)n+=hyp(A(l,i),Bp(l,i));return n};
function plate(){const R=real(),nd=S.lines.reduce((s,l)=>s+l.ds.length*l.st*10,0),sts=new Set(R.map(l=>l.st));let h="";
 const hint=note||(fold?"":tool==="view"?(R.length?"":"Чтобы рисовать, нажмите прицел или карандаш"):!R.length?(mode==="hand"?"Ведите пальцем вдоль крыши":cur()?`${onPh()?"Двигайте фото":"Двигайте лист"} к следующему углу`:onPh()?"Двигайте фото: угол дома — под прицел":"Двигайте лист и ставьте точки"):"");
 if(hint)h=`<div class="x">${hint}</div>${note&&undoNote?`<button id="tb" class="n">${noteBtn[0]}</button>`:""}`;
 else if(R.length){const l=sel?.k==="l"&&L(sel.l);h=`<button id="sum" aria-haspopup="true" aria-expanded="${listOpen}">`+(l?`<span style="color:${T.drawing.story[l.st-1]}">Линия ${R.indexOf(l)+1} · ${ft(lenOf(l))}</span>`:`<span style="color:${sts.size===1?T.drawing.story[[...sts][0]-1]:"inherit"}">gutter ${ft(total()).split(" ")[0]}</span>${nd?`<span style="color:${T.drawing.part.ds}">downspout ${nd}′</span>`:""}`)+"</button>";if(checksN())h+=`<button id="chk">${ic("warn",16)}Проверить ${checksN()}</button>`}
 $("plate").innerHTML=h;$("plate").hidden=!h;on("tb",()=>noteBtn[1]());on("sum",()=>{listOpen=!listOpen;menuOpen=false;menu();plate()});on("chk",()=>{chkOpen=true;listOpen=menuOpen=false;menu();checks()});list()}
// лист «Проверка чертежа», как в приложении; сюда же — что клиент не выбрал
function checks(){const e=$("checks");e.hidden=!chkOpen;if(!chkOpen)return;const R=real(),D=dry();if(!checksN()){chkOpen=false;e.hidden=true;return}e.innerHTML=`<div class="row"><b>Проверка чертежа</b><span class="sp"></span><button class="q" id="kx" aria-label="Закрыть">${ic("close")}</button></div>`+D.map(l=>`<div class="it">${ic("warn",20)}<div><div>Не хватает downspout</div><small>Gutter ${ft(lenOf(l))}: downspout 0 из 1</small></div><button class="b" data-put="${l.id}">Поставить</button><button class="n" data-ok="${l.id}">Оставить так</button></div>`).join("");
 on("kx",()=>{chkOpen=false;checks()});on("kc",()=>{colorOk=true;chkOpen=false;checks();say("Выбрано для всего чертежа")});e.querySelectorAll("[data-ok]").forEach(b=>b.onclick=()=>{taps++;kept.add(+b.dataset.ok);checks();plate()});
 e.querySelectorAll("[data-put]").forEach(b=>b.onclick=()=>{taps++;const l=L(+b.dataset.put),i=segs(l)-1,n=hyp(A(l,i),Bp(l,i));chkOpen=false;checks();step(()=>l.ds.push({i,t:Math.max(.5,1-FT/n)}));if(tool==="view"){tool="line";mode="hand"}sel=null;buzz(28);sayUndo("Поставлено downspout: 1");ui();fly({...fitTo(l.p,70)},260,()=>blink({k:"d",l:l.id,i:l.ds.length-1}))})}
function list(){const e=$("list"),R=real();if(!R.length)listOpen=false;e.hidden=!listOpen;if(!listOpen)return;e.innerHTML=R.map((l,i)=>`<button data-l="${l.id}" aria-pressed="${sel?.k==="l"&&sel.l===l.id}"><i style="background:${T.drawing.story[l.st-1]}"></i><span>Линия ${i+1}</span><span class="m">эт ${l.st}</span><b>${ft(lenOf(l))}</b></button>`).join("")+`<button id="lall">${ic("note",22)}<span>Все количества</span></button>`;e.style.top=$("plate").getBoundingClientRect().bottom-$("phone").getBoundingClientRect().top+8+"px";
 on("lall",()=>{listOpen=false;same()});e.querySelectorAll("[data-l]").forEach(b=>b.onclick=()=>{taps++;const l=L(+b.dataset.l);listOpen=false;note="";/* выбранное правят карандашом */if(cur())S.cur=null;tool="line";mode="hand";pick({k:"l",l:l.id});const P=l.p.map(scr);if(P.some(p=>p[0]<20||p[0]>W-20||p[1]<TOP||p[1]>H-BOT))fly(fitTo(l.p,60),260)})}
const AIMI=`<svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/></svg>`;
// «Закончить линию» целиком, если рядом хватает места «Поставить точку»
function fitFin(){const f=$("fin"),g=$("go");if(!f||!g)return;f.textContent="Закончить линию";const s=document.createElement("span");s.textContent="Поставить точку";g.replaceChildren(s);if(s.offsetWidth+24>g.clientWidth)f.textContent="Закончить";g.textContent=""}
function menu(){const e=$("menu");e.hidden=!menuOpen;$("h4")?.setAttribute("aria-expanded",menuOpen);if(!menuOpen)return;const R=[["image","Фото под чертежом",()=>{sheetOpen=true;sheet()}],["camera","Фото объекта · 3",same],["box","Показать в 3D",same],["layers","Слои…",same],0,linked&&["link","Сменить клиента…",same],["help","Как рисовать",same],0,["trash","Удалить замер",same,"bad"]].filter(x=>x!==false);
 e.innerHTML=R.map(x=>x?`<button role="menuitem" class="${x[3]||""}">${ic(x[0],22)}<span>${x[1]}</span></button>`:"<hr>").join("")+`<div class="sv">${ic("check",16)}Чертёж сохраняется сам</div>`;const A2=R.filter(Boolean);e.querySelectorAll("button").forEach((b,i)=>b.onclick=()=>{taps++;menuOpen=false;menu();A2[i][2]()})}
// одно окно всего о фото под чертежом; лист виден над ним — прозрачность видно сразу
function sheet(){const e=$("sheet");e.hidden=!sheetOpen;if(!sheetOpen)return;const p=onPh();e.innerHTML=`<div class="row"><b>Фото под чертежом</b><span class="sp"></span><button class="q" id="sx" aria-label="Закрыть">${ic("close")}</button></div>`+(p?`<div class="row ph"><img src="${PH}" alt="Фото крыши"><label>Прозрачность<input type="range" id="sd" min="0" max="80" step="5" value="${Math.round((1-dim)*100)}"></label></div><div class="row"><button class="b f" id="sr">${ic("image",20)}Заменить</button><button class="b f bad" id="so">${ic("imageOff",20)}Убрать</button></div>`:`<button class="b y" id="sa">Выбрать фото</button>`);
 on("sx",()=>{sheetOpen=false;sheet()});on("sr",()=>{sheetOpen=false;sheet();same()});on("so",()=>{bg="blank";sheetOpen=false;sheet();ui();noteBtn=["Вернуть",()=>{bg="photo";note="";ui()}];say("Фото убрано",5000,true)});on("sa",()=>{bg="photo";dim=1;sheetOpen=false;sheet();ui()});if(p)$("sd").oninput=ev=>{dim=1-ev.target.value/100;draw()}}
// одна кнопка, как в приложении: есть клиент и что считать — «Смета», иначе «Готово»; записали → отметка на ней → переход
const sig=()=>JSON.stringify(S.lines),estOn=()=>linked&&real().length>0,estWord=()=>!est?"Сделать смету":est===sig()?"Открыть смету":"Обновить смету";
function done(){if(saving)return;closeWin();if(cur()?.p.length>1)step(()=>{S.cur=null});else{S.cur=null;tidy()}sel=null;fold=null;note="";tool="view";saving=true;ui();buzz(28);const calm=matchMedia("(prefers-reduced-motion:reduce)").matches;setTimeout(()=>{saving=false;const w=estOn()&&estWord();if(w)est=sig();ui();openView(w)},calm?MO.longPressMs:MO.durSlow+MO.longPressMs)}
function openView(w){const e=$("view"),o={v,C,W,H,TOP,BOT};const R=real();W=340;H=230;TOP=8;BOT=8;C=[170,115];let g="";if(R.length){v={...fitTo(R.flatMap(l=>l.p),34)};const pb=bg;bg="blank";g=scene(true);bg=pb}({v,C,W,H,TOP,BOT}=o);
 const pic=`<svg viewBox="0 0 340 230">${g}</svg><button class="b" id="ve">${ic("pencil",20)}Изменить чертёж</button>`,nd=S.lines.reduce((s,l)=>s+l.ds.length*l.st*10,0);
 e.innerHTML=`<div class="row"><button class="q" id="vb" aria-label="Назад">${ic("chevronLeft")}</button><b>${w?"Смета":"Просмотр замера"}</b></div>`+(w?`<div class="card"><small>${WHO[0]}${WHO[1]?" · "+WHO[1]:""}</small><b>${{"Сделать смету":"Смета сделана по чертежу","Обновить смету":"Смета обновлена по чертежу","Открыть смету":"Смета по чертежу"}[w]}</b><div class="row"><span>Gutter</span><span class="sp"></span><span>${ft(total()).split(" ")[0]}</span></div>${nd?`<div class="row"><span>Downspout</span><span class="sp"></span><span>${nd}′</span></div>`:""}</div><div class="card">${pic}</div>`:`<div class="card"><small>Сейчас</small><b>${real().length?"Выберите клиента":"Чертёж пуст"}</b>${real().length?`<button class="b y" id="vl">Привязать</button>`:""}</div><div class="card"><b>${linked?WHO[0]:"Без клиента"}</b><span>gutter ${ft(total()).split(" ")[0]}</span>${pic}</div>`)+`<small class="c">Дальше — как сейчас в приложении</small>`;e.hidden=false;const back=()=>{e.hidden=true;ui();fly(whole())};on("vb",back);on("ve",back);on("vl",()=>{link();e.hidden=true;ui();fly(whole())})}
function ui(){const place=aiming(),win=!$("win").hidden;document.body.classList.toggle("wide",innerWidth>=744);document.body.classList.toggle("desk",innerWidth>=1200);
 seg($("bg"),[["photo","Фото"],["blank","Пусто"]],bg,k=>{bg=k;reset()});seg($("va"),[["0","Было"],["1","Стало"]],$("old").hidden?"1":"0",k=>{const f=$("old");f.hidden=k==="1";if(k==="0"&&!f.srcdoc)f.srcdoc=new TextDecoder().decode(Uint8Array.from(atob($("oldsrc").textContent.trim()),c=>c.charCodeAt(0)));ui()});
 const q=(i,n,l,x="")=>`<button class="q" id="${i}" aria-label="${l}" ${x}>${ic(n)}</button>`,yd=!place&&!win&&!sel&&real().length;
 $("head").innerHTML=q("h1","chevronLeft","Назад")+(linked?`<button id="who"><b class="${WHO[1]?"":"two"}">${WHO[0]}</b>${WHO[1]?`<small>${WHO[1]}</small>`:""}</button>`:`<button id="who" class="o" aria-label="Привязать к лиду или клиенту"><span>Привязать</span><span>к клиенту</span></button>`)+`<span class="sp"></span>`+q("h4","more","Ещё",`aria-expanded="${menuOpen}"`)+`<button id="done" class="${saving?"saved":yd?"y":""}" aria-label="${saving?(net?"Сохранено":"Сохранено на телефоне"):estOn()?estWord():"Готово"}"><span class="lb">${estOn()?"Смета":"Готово"}</span><span class="sv"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path pathLength="1" d="${icons.check}"/></svg><span>Сохранено${net?"":"<br>на телефоне"}</span></span></button>`;
 $("net").hidden=net;$("net").innerHTML=net?"":`${ic("offline",20)}<div>Нет сети — сохранено в телефоне<small>Отправится, когда будет связь</small></div>`;
 $("flo").innerHTML=q("north","compass","Север вверх","hidden")+(wide()?(innerWidth>=1200?`<button class="q w" id="turn">${ic("refresh",20)}Повернуть на 90°</button>`:q("turn","refresh","Повернуть на 90°")):"")+q("fit","expand","Весь рисунок","hidden");
 on("h1",same);on("who",()=>linked?same():link());on("north",()=>fly({...v,r:0}));on("turn",()=>fly({...whole(),r:(Math.round(v.r/(Math.PI/2))+1)*Math.PI/2}));on("fit",()=>fly(whole()));on("h4",()=>{menuOpen=!menuOpen;listOpen=false;plate();menu()});menu();on("done",done);
 // второй этаж — только когда есть что нажать
 let a="";const l=sel&&L(sel.l),noCap=l&&sel.k==="v"&&isEnd(l,sel.i)&&(l.nc||[])[sel.i?1:0],bin=`<button class="b i" id="del" ${noCap?"disabled":""} aria-label="${!l||sel.k!=="v"?"Удалить":isEnd(l,sel.i)?"Удалить End Cap":"Разъединить угол"}">${ic("trash")}</button>`;
 if(place&&!l)a=(tool==="line"&&cur()?.p.length>1?`<button class="b" id="fin" aria-label="Закончить линию">Закончить</button>`:"")+`<button class="b y" id="go"></button>`;
 else if(l&&tool!=="view")a=(sel.k==="s"?`<button class="b f" id="len">Длина</button><button class="b f" id="mid">Добавить угол</button>`:sel.k==="v"?(isEnd(l,sel.i)?`<button class="b f" id="more">Продолжить точками</button>`:`<span class="sp"></span>`):`<span class="sp"></span>`)+bin;
 $("act").innerHTML=a;$("act").hidden=!a;on("go",go);on("fin",finish);on("len",()=>openLen());on("mid",addMid);on("cut",cutHere);on("more",goOn);on("del",del);
 fitFin();tools();plate();draw();if(innerWidth>=1200)document.querySelectorAll(".q,#tools button,#del").forEach(b=>{b.title=b.getAttribute("aria-label")||""})}
function tools(){const t=(id,i,x="",lab="")=>`<button id="${id}" aria-label="${lab}" ${x}>${ic(i)}</button>`;let h;
 if(fold==="story")h=`<button id="f0" aria-label="Закрыть">${ic("close")}</button>`+[1,2,3,4].map(n=>`<button data-f="${n}" aria-pressed="${n===stNow()}"><span class="w">Эт ${n}<i style="background:${T.drawing.story[n-1]}"></i></span></button>`).join("");
 else if(fold)h=`<button id="f0" class="k">${ic("sliders")}Размер</button>`+(fold==="line"?[["xsK","K-Style"],["xsHalf","Half"],["xsFascia","Fascia"],["xsBox","Box"]]:[["dsRect","Rect"],["dsRectRibbed","Ribbed"],["dsRound","Round"],["dsRoundRibbed","Corrug."]]).map(([k,w])=>`<button class="k" data-f="${k}" aria-pressed="${k===kind[fold]}">${ic(k,22)}${w}</button>`).join("");
 else{const P=(id,i,on_,lab)=>`<button id="${id}" class="t ${on_?"c":""}" aria-label="${lab}" aria-pressed="${on_}">${i}</button>`;
  h=P("t-view",ic("eye"),false,"Смотреть").replace(`class="t "`,`class="t"`).replace(`aria-pressed="false"`,`aria-pressed="${tool==="view"}"`)+P("t-pts",AIMI,tool==="line"&&mode==="pts","Gutter точками")+P("t-hand",ic("pencil"),tool==="line"&&mode==="hand","Gutter пальцем")+P("t-ds",ic(kind.ds),tool==="ds","Downspout")
  +`<button id="t-st" class="c" aria-label="Этаж"><span class="w">Эт ${stNow()}<i style="background:${T.drawing.story[stNow()-1]}"></i></span></button>`+t("undo","undo",past.length?"":"disabled","Вернуть")+t("redo","redo",next.length?"":"disabled","Вперёд")+(wide()?`<button class="g" id="grip" aria-label="Перенести панель">${ic("grip",20)}</button>`:"")}
 const e=$("tools");e.innerHTML=h;for(const[id,m]of[["t-pts","pts"],["t-hand","hand"]])on(id,()=>{if(tool==="line"&&mode===m){fold="line";plate();tools()}else setMode(m)});on("t-view",()=>{put("view");if(!seen){seen=true;say("Смотреть: листать чертёж, ничего не изменится")}});on("t-ds",()=>{if(tool==="ds"){fold="ds";plate();tools()}else put("ds")});on("t-st",()=>{fold="story";tools()});on("grip",same);on("undo",undo);on("redo",redo);
 on("f0",()=>{if(fold!=="story")same();fold=null;tools()});e.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>{taps++;if(fold==="story"){const n=+b.dataset.f,l=sel?L(sel.l):aiming()?cur():null;const w=l?.st;story=n;if(l&&w!==n){if(!sel&&l.p.length>1){rest=[...l.p.at(-1)];step(()=>{S.cur=null});sayUndo(`Линия ${w} этажа закончена`);blink({k:"l",l:l.id})}else step(()=>{l.st=n})}}else kind[fold]=b.dataset.f;fold=null;ui()})}
const stNow=()=>(sel&&L(sel.l)||aiming()&&cur())?.st||story;
const put=k=>{tool=k;sel=null;fold=null;listOpen=false;ui()};
function setMode(m){mode=m;tool="line";sel=null;fold=null;listOpen=false;note="";closeWin();if(m==="hand"&&S.lines.length&&!told.hand){told.hand=1;say("Коснитесь угла, потом тяните",4200)}else if(S.lines.length)say(m==="pts"?"Точками":"Пальцем",1600);ui();if(m==="pts"&&cur())fly({...v,c:[...cur().p.at(-1)]},220)}
// --- точки
function go(){if(performance.now()<quiet)return;sel=null;cancelAnimationFrame(anim);anim=0;const c=cur(),s=snap,p=[...target()];
 if(tool==="ds"){if(!s||s.there)return;putDs(s);return}
 if(c&&s?.kind!=="close"&&hyp(c.p.at(-1),p)*v.k<10){say("Сначала сдвиньте к следующему углу");buzz([18,40,18]);return}
 let lit=null;step(()=>{
  if(s?.kind==="close"){c.closed=true;S.cur=null;lit=c.id}
  else if(s?.kind==="cont"){const l=L(s.l);if(s.head)flip(l);S.cur=l.id;story=l.st}
  else if(s?.kind==="join"){lit=join(c,L(s.l),s.head)}
  else if(c){c.p.push(p);if(c.nc)c.nc[1]=false}else{const l={id:uid++,st:story,closed:false,p:[p],ds:[]};S.lines.push(l);S.cur=l.id}});
 buzz(28);if(lit){rest=[...p];quiet=performance.now()+450;blink({k:"l",l:lit})}ui();if(s?.kind==="close")fly(whole(),320)}
function putDs(s){step(()=>L(s.l).ds.push({i:s.i,t:s.t}));buzz(28);blink({k:"d",l:s.l,i:L(s.l).ds.length-1});/* линия ещё ведётся — снова Gutter */if(mode==="pts"&&cur())tool="line";ui()}
const flip=l=>reshape([l],()=>{l.p.reverse();if(l.nc)l.nc.reverse();return[l]});
// конец линии c встаёт на конец линии l: одна линия
const join=(c,l,head)=>{c.nc=null;reshape([c,l],()=>{c.p.push(...(head?l.p:[...l.p].reverse()));S.lines=S.lines.filter(x=>x!==l);return[c]});S.cur=null;return c.id};
function finish(){const id=S.cur;rest=[...cur().p.at(-1)];quiet=performance.now()+450;step(()=>{S.cur=null});blink({k:"l",l:id});if(!told.fin){told.fin=1;say("Линия готова. Дальше — новая",3600)}ui()}
const back=(from,to)=>{if(!from.length)return;to.push(JSON.stringify(S));S=JSON.parse(from.pop());uid=Math.max(uid,...S.lines.map(l=>l.id+1));sel=null;note="";undoNote=false;rest=null;closeWin();buzz(8);if(cur())story=cur().st;ui();const c=cur(),p=c&&scr(c.p.at(-1));if(aiming()&&p&&(p[0]<10||p[0]>W-10||p[1]<TOP||p[1]>H-BOT))fly({...v,c:[...c.p.at(-1)]},220)},undo=()=>back(past,next),redo=()=>back(next,past);
// --- руками
const pick=s=>{sel=s;if(s){buzz(8);blink(s)}ui()};
function hit(p){let b=null;const t=(d,r,s)=>{if(d<r&&(!b||d<b.d))b={d,...s}};for(const l of S.lines)l.ds.forEach((d,i)=>t(hyp(scr(dsAt(l,d)),p),20,{k:"d",l:l.id,i}));if(b)return b;for(const l of S.lines)l.p.forEach((q,i)=>t(hyp(scr(q),p),22,{k:"v",l:l.id,i}));
 if(b&&b.d>10){const l=L(b.l);/* короткая сторона: середина — сторона, не угол */for(let i=0;i<segs(l);i++){const a=scr(A(l,i)),c=scr(Bp(l,i)),q=proj(p,a,c);if(q.d<12&&q.t>.35&&q.t<.65&&hyp(a,c)<64)return{k:"s",l:l.id,i}}}
 if(b)return b;for(const l of S.lines)for(let i=0;i<segs(l);i++)t(proj(p,scr(A(l,i)),scr(Bp(l,i))).d,20,{k:"s",l:l.id,i});return b}
function del(){const s=sel,l=s&&L(s.l);if(!l)return;/* как doDelete в приложении: у конца — только End Cap, угол — разъединить, линии остаются */if(s.k==="v"){if(!isEnd(l,s.i))return cutHere();const e=s.i?1:0;if((l.nc||[])[e])return;step(()=>{l.nc=[...(l.nc||[false,false])];l.nc[e]=true});buzz(28);sayUndo("End Cap удалена");return ui()}step(()=>{if(s.k==="l")S.lines=S.lines.filter(x=>x!==l);else if(s.k==="d")l.ds.splice(s.i,1);
  else reshape([l],()=>{if(l.closed){l.p=[...l.p.slice(s.i+1),...l.p.slice(0,s.i+1)];l.closed=false;return[l]}const r={...l,id:uid++,p:l.p.slice(s.i+1),ds:[]};l.p=l.p.slice(0,s.i+1);if(r.p.length>1)S.lines.push(r);if(S.cur===l.id)S.cur=null;return[l,r]})});
 const word=s.k==="l"?"Линия удалена":s.k==="d"?"Downspout удалён":"Сторона удалена";sel=null;buzz(28);sayUndo(word);ui()}
function addMid(){const l=L(sel.l),i=sel.i;step(()=>reshape([l],()=>{l.p.splice(i+1,0,add(A(l,i),sub(Bp(l,i),A(l,i)),.5));return[l]}));pick({k:"v",l:l.id,i:i+1})}
function cutHere(){const l=L(sel.l),i=sel.i;let r;step(()=>reshape([l],()=>{if(l.closed){l.p=[...l.p.slice(i),...l.p.slice(0,i),[...l.p[i]]];l.closed=false;return[l]}r={...l,id:uid++,p:l.p.slice(i).map(p=>[...p]),ds:[]};l.p=l.p.slice(0,i+1);S.lines.push(r);if(S.cur===l.id)S.cur=null;return[l,r]}));sel=null;sayUndo("Угол разъединён");blink({k:"l",l:(r||l).id});ui()}
function goOn(){const l=L(sel.l),h=sel.i===0;step(()=>{if(h)flip(l);S.cur=l.id});story=l.st;tool="line";mode="pts";sel=null;ui();fly({...v,c:[...l.p.at(-1)]},240)}
function setLen(l,i,n){const a=A(l,i),b=Bp(l,i),u=unit(a,b),d=[u[0]*(n-hyp(a,b)),u[1]*(n-hyp(a,b))],N=l.p.length;
 if(!l.closed){for(let j=i+1;j<N;j++)l.p[j]=add(l.p[j],d);return}
 const j=(i+1)%N,k=(i+2)%N,m=(i+3)%N,nb=add(b,d),x=isect(nb,unit(b,l.p[k]),l.p[k],unit(l.p[k],l.p[m]));l.p[j]=nb;if(k!==i)l.p[k]=x&&m!==j?x:add(l.p[k],d)}
const closeWin=()=>{$("win").hidden=true;document.activeElement?.blur?.()};
function openLen(live){const s=live?null:sel,l=live?cur():L(s.l),from=live&&[...l.p.at(-1)],to=live&&[...target()],ea=live?from:A(l,s.i),eb=live?to:Bp(l,s.i),n=Math.round(hyp(ea,eb)/FT*12),w=$("win");w.innerHTML=`<div>Длина стороны</div><div class="row"><label><input id="lf" inputmode="numeric" autocomplete="off" value="${Math.floor(n/12)}" aria-label="Футы">ft</label><label><input id="li" inputmode="decimal" autocomplete="off" value="${n%12}" aria-label="Дюймы">in</label></div><div class="row"><button type="button" class="b" id="ln">Отмена</button><button type="submit" class="b y" id="ly">Применить</button></div>`;w.hidden=false;ui();
 // сторона видна под окном
 const c=scr(add(ea,sub(eb,ea),.5)),low=TOP+200;if(!live&&c[1]<low)fly({...v,c:add(v.c,rot([0,-(low+20-c[1])/v.k],-v.r))},200);
 $("lf").focus();$("lf").select();on("ln",()=>{closeWin();ui()});w.onsubmit=e=>{e.preventDefault();taps++;const g=x=>parseFloat(x.value.replace(",","."))||0,z=(g($("lf"))+g($("li"))/12)*FT;if(z<FT){say("Введите длину");$("lf").focus();return}if(live){const q=add(from,unit(from,to),z);step(()=>cur().p.push(q));closeWin();buzz(28);ui();fly({...v,c:[...q]},220);return}step(()=>setLen(l,s.i,z));closeWin();buzz(28);blink(s);ui()}}
// --- пальцы
// как grabRule в приложении: едет только выбранное (или после удержания); с «Gutter» по пустому месту и от конца — новая сторона; остальное двигает чертёж
let holdT=0;const grab=h=>{if(h){if(sel?.k==="l"&&h.l===sel.l)return{k:"l",l:sel.l};if(sel&&sel.k===h.k&&sel.l===h.l&&sel.i===h.i)return{k:h.k,l:h.l,i:h.i};const l=L(h.l);if(tool==="ds"&&h.k==="v"&&sel?.k==="s"&&sel.l===h.l&&(h.i===sel.i||h.i===(sel.i+1)%l.p.length))return{k:"v",l:h.l,i:h.i};if(h.k!=="v")return null;return tool==="line"?{k:"new",at:[...l.p[h.i]],onto:isEnd(l,h.i)&&l.st===story?{l:l.id,h:h.i===0}:null}:null}return tool==="line"?{k:"new"}:null};
const fingers=new Map();let g0=null,drag=null;const at=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
const settle=()=>{if(aiming()&&tool==="line"&&snap)fly({...v,c:[...snap.p]},140);else if(aiming()&&snap&&snap.d*v.k<30)fly({...v,c:[...snap.p]},140)};
cv.addEventListener("pointerdown",e=>{cancelAnimationFrame(anim);anim=0;cv.setPointerCapture(e.pointerId);const p=at(e);if(!fingers.size){if(performance.now()<quiet){g0={p,dead:true};fingers.set(e.pointerId,p);return}taps++;g0={p,moved:0,multi:false,rt:0};drag=null;if(fold){fold=null;tools()}if(menuOpen||sheetOpen||chkOpen){menuOpen=sheetOpen=chkOpen=false;menu();sheet();checks();g0={p,dead:true};fingers.set(e.pointerId,p);return}if(listOpen){listOpen=false;plate()}clearTimeout(holdT);if(mode==="hand"&&tool!=="view"){const h=hit(p);drag=grab(h);if(h&&drag?.k!==h.k)holdT=setTimeout(()=>{if(fingers.size===1&&g0.moved<6){drag={k:h.k,l:h.l,i:h.i};g0.held=true;pick(drag)}},500)}}
 fingers.set(e.pointerId,p);if(fingers.size>1){g0.multi=true;clearTimeout(holdT);if(!drag?.go||drag.k==="new"){drag=null;draw()}}});
cv.addEventListener("pointermove",e=>{const was=fingers.get(e.pointerId);if(!was||g0.dead)return;const p=at(e);
 if(fingers.size===2&&!drag?.go){const o=[...fingers].find(q=>q[0]!==e.pointerId)[1],k=hyp(p,o)/(hyp(was,o)||1);let r=ang(o,p)-ang(o,was);r=Math.atan2(Math.sin(r),Math.cos(r));g0.rt+=r;if(!g0.rot){if(Math.abs(g0.rt)>9*D)g0.rot=true;r=0}
  if(aiming()){v.k=cl(v.k*k,KMIN,KMAX);v.r+=r}// щипок и поворот — вокруг прицела
  else{const m=add(was,sub(o,was),.5),n=add(p,sub(o,p),.5),q=pho(m);v.k=cl(v.k*k,KMIN,KMAX);v.r+=r;v.c=sub(q,rot(sub(n,C),-v.r).map(x=>x/v.k))}}
 else if(fingers.size===1||drag?.go){g0.moved=Math.max(g0.moved,hyp(p,g0.p));if(g0.moved<6)return;if(drag&&!g0.multi||drag?.go){if([...fingers.keys()][0]===e.pointerId)move(p)}else{const d=g0.go?was:g0.p;v.c=sub(v.c,rot(sub(p,d),-v.r).map(x=>x/v.k))}g0.go=true}
 fingers.set(e.pointerId,p);draw()});
function move(s){const q=pho(s),px=1/v.k;
 if(!drag.go){drag.go=true;drag.from=pho(g0.p);if(drag.k==="new")drag.stroke={a:drag.from,b:q};else{past.push(JSON.stringify(S));next=[];drag.was=JSON.parse(JSON.stringify(L(drag.l).p));sel={k:drag.k,l:drag.l,i:drag.i};flash={s:sel,t:performance.now()};$("act").style.visibility="hidden";tools()}buzz(8)}
 const l=L(drag.l),d=sub(q,drag.from);drag.guide=null;drag.sq=null;let key="";
 if(drag.k==="new"){let a=drag.stroke.a,e=null;if(drag.at)a=drag.at;for(const o of S.lines)if(!o.closed&&o.st===(drag.onto?L(drag.onto.l).st:story))for(const h of[true,false]){const z=h?o.p[0]:o.p.at(-1);if(!drag.at&&hyp(z,drag.from)<24*px){a=z;drag.onto={l:o.id,h}}if(hyp(z,q)<ENDS*px&&z!==a)e={l:o.id,h,z}}
  const o=drag.onto&&L(drag.onto.l),pr=o&&(drag.onto.h?o.p[1]:o.p.at(-2));let b=q;if(!e&&pr){const w=ang(pr,a),x=ang(a,q),m=Math.round((x-w)/(45*D)),u=dir(w+m*45*D);if(Math.abs(Math.sin(x-w-m*45*D))<Math.sin(5*D)){b=add(a,u,(q[0]-a[0])*u[0]+(q[1]-a[1])*u[1]);drag.guide=[{a,b}];key="a"+m}}drag.stroke={a,b:e?e.z:b};drag.end=e;if(e)key="e"}
 else if(drag.k==="l")l.p=drag.was.map(p=>add(p,d));
 else if(drag.k==="d"){let b=null;for(let i=0;i<segs(l);i++){const z=proj(q,A(l,i),Bp(l,i));if(!b||z.d<b.d)b={...z,i}}Object.assign(l.ds[drag.i],{i:b.i,t:b.t})}
 else if(drag.k==="s"){const N=l.p.length,i=drag.i,j=(i+1)%N,o=drag.was,a=o[i],b=o[j],u=unit(a,b),n=[-u[1],u[0]],pa=l.closed||i>0?o[(i-1+N)%N]:null,nb=l.closed||j<N-1?o[(j+1)%N]:null;
  if(!pa&&!nb){l.p[i]=add(a,d);l.p[j]=add(b,d)}else{let h=d[0]*n[0]+d[1]*n[1];if(Math.abs(h)*v.k<5)h=0;const s1=add(a,n,h),s2=add(b,n,h);/* соседняя стоит почти прямо — скользим по ней, косая — тянется за концом */l.p[i]=pa&&isect(s1,u,a,unit(pa,a),.94)||s1;l.p[j]=nb&&isect(s1,u,b,unit(nb,b),.94)||s2}}
 else{const N=l.p.length,i=drag.i,o=drag.was;let p=add(o[i],d),pr=l.closed||i>0?(i-1+N)%N:null,nx=l.closed||i<N-1?(i+1)%N:null;drag.end=null;
  if(isEnd(l,i)){for(const m of S.lines)if(!m.closed&&m.st===l.st)for(const h of[true,false]){const z=h?m.p[0]:m.p.at(-1);if(m===l&&(h===(i===0)||N<3))continue;if(hyp(z,p)<ENDS*px){drag.end={l:m.id,h};p=[...z];key="e"}}}
  if(!drag.end){const R=[];for(const[c,far]of[[pr,pr==null?null:l.closed||pr>0?(pr-1+N)%N:null],[nx,nx==null?null:l.closed||nx<N-1?(nx+1)%N:null]])if(c!=null){R.push({c,a:o[c],u:unit(o[c],o[i]),deg:0});if(far!=null&&far!==i){const w=ang(o[far],o[c]);for(const g of[90,0,45,135])R.push({c,a:o[c],u:dir(w+g*D),deg:g,far:o[far]})}}
   const off=r=>Math.abs((p[0]-r.a[0])*r.u[1]-(p[1]-r.a[1])*r.u[0]);const c=R.filter(r=>off(r)<10*px&&hyp(p,r.a)>20*px).sort((x,y)=>off(x)-off(y));if(c.length){const r=c[0];let z=add(r.a,r.u,(p[0]-r.a[0])*r.u[0]+(p[1]-r.a[1])*r.u[1]),w=null;for(const t of c)if(t.c!==r.c){const x=isect(r.a,r.u,t.a,t.u);if(x&&hyp(x,p)<14*px){z=x;w=t;break}}p=z;drag.guide=[r,w].filter(Boolean).map(t=>({a:t.a,b:p}));const sq=[r,w].find(t=>t?.deg===90&&t.far);if(sq)drag.sq=[sq.a,sq.far,p];key=drag.guide.map((g,i)=>[r,w][i].deg+"/"+[r,w][i].c).join()}}
  l.p[i]=p}
 if(key!==drag.key){if(key)buzz(8);drag.key=key}}
const mid2=(a,b)=>add(a,sub(b,a),.5);
function drop(){$("act").style.visibility="";const d=drag;drag=null;const l=L(d.l);if(d.k==="new"){const{a,b}=d.stroke;if(hyp(a,b)*v.k>20){let id;const fresh=!d.onto&&!d.at&&!d.end;step(()=>{const o=d.onto&&L(d.onto.l),e=d.end&&L(d.end.l);if(o){if(d.onto.h)flip(o);if(e===o)o.closed=true;else if(e)join(o,e,d.end.h);else o.p.push(b);id=o.id}else if(e){if(d.end.h)flip(e);e.p.push(a);id=e.id}else{id=uid++;S.lines.push({id,st:story,closed:false,p:[a,b],ds:[]})}});buzz(28);const nl=L(id);let si=0,bd=1e9;for(let i=0;i<segs(nl);i++){const q=proj(mid2(a,b),A(nl,i),Bp(nl,i)).d;if(q<bd){bd=q;si=i}}sel={k:"s",l:id,i:si};blink(sel);if(fresh)sayUndo("Линия добавлена")}}
 else if(d.end){if(d.end.l===l.id)reshape([l],()=>{l.p.splice(d.i,1);l.closed=true;return[l]});else{if(d.i===0)flip(l);l.p.pop();join(l,L(d.end.l),d.end.h)}tidy();sel=null;buzz(28);blink({k:"l",l:l.id})}
 ui()}
const up=e=>{if(!fingers.delete(e.pointerId))return;const g=g0;clearTimeout(holdT);if(g.dead)return;if(drag?.go){if(!fingers.size||e.type==="pointercancel"){drop();g.dead=fingers.size>0}return}if(fingers.size)return;if(e.type==="pointercancel"){drag=null;draw();return}
 if(g.multi){if(Math.abs(Math.atan2(Math.sin(v.r),Math.cos(v.r)))<4*D&&v.r)fly({...v,r:0},120,settle);else settle();return}
 if(g.moved<6){drag=null;if(g.held)return;if(!aiming())tapHand(g.p);else if(liveBox&&Math.abs(g.p[0]-liveBox[0])<=liveBox[2]/2&&Math.abs(g.p[1]-liveBox[1])<=18)openLen(true);else if(aimPicks(g.p))tapHand(g.p);else if(sel)pick(null);else{const t=performance.now(),two=lastTap&&lastTap.pts&&t-lastTap.t<300&&hyp(lastTap.p,g.p)<22;lastTap=two?null:{t,p:g.p,pts:true};two?fly(whole()):fly({...v,c:pho(g.p)},220,settle)}return}settle()};
// с прицелом: линия, угол, downspout и число под пальцем — выбрать; конец, пока ведём линию, — подвести под прицел («Замкнуть», «Соединить»)
const labAt=p=>labs.find(l=>Math.abs(l.x-p[0])<=l.w/2&&Math.abs(l.y-p[1])<=Math.max(l.h/2,14)),aimPicks=p=>{const h=hit(p);if(!h)return !!labAt(p);if(h.k==="v"&&cur()&&isEnd(L(h.l),h.i))return false;return tool!=="ds"||h.k==="d"};
// касания — как tapRule: одно выбирает, два по тому же — окно свойств, два по пустому — весь рисунок, по длине — окно длины
function tapHand(p){const now=performance.now(),h=hit(p),key=h?h.k+h.l+"/"+h.i:"",dbl=lastTap&&lastTap.key===key&&now-lastTap.t<300;lastTap=dbl?null:{t:now,key};if(tool==="view"){if(h)say("Просмотр. Чтобы менять, нажмите карандаш");else if(dbl)fly(whole());return}
 const t=!dbl&&labs.find(l=>Math.abs(l.x-p[0])<=l.w/2&&Math.abs(l.y-p[1])<=Math.max(l.h/2,14));if(t&&!(h&&h.d<9)){lastTap=null;pick({k:"s",l:t.l,i:t.i});openLen();return}
 if(tool==="ds"&&(!h||h.k==="s")){lastTap=null;let b=null;for(const l of S.lines)for(let i=0;i<segs(l);i++){const q=proj(pho(p),A(l,i),Bp(l,i));if(q.d*v.k<33&&(!b||q.d<b.d))b={...q,l:l.id,i}}if(!b)return pick(null);if(stands(b.q))return say("Уже стоит");return putDs(b)}
 if(dbl){if(h)say("Окно свойств — как сейчас в приложении");else if(tool==="line")fly(whole());return}
 pick(h?{k:h.k,l:h.l,i:h.i}:null)}
cv.addEventListener("pointerup",up);cv.addEventListener("pointercancel",up);
for(const t of["touchstart","touchmove"])cv.addEventListener(t,e=>e.preventDefault(),{passive:false});
cv.addEventListener("wheel",e=>{e.preventDefault();v.k*=Math.exp(-e.deltaY*.0015);draw()},{passive:false});
$("th").onclick=()=>{setTheme(theme==="dark"?"light":"dark");ui()};addEventListener("resize",()=>draw());
function reset(){menuOpen=sheetOpen=saving=chkOpen=false;est=null;colorOk=false;kept.clear();checks();dim=1;$("view").hidden=true;menu();sheet();S={lines:[],cur:null};past=[];next=[];sel=null;rest=null;undoNote=false;listOpen=false;mode="pts";tool="line";story=1;taps=0;note="";fold=null;closeWin();v.r=0;draw();Object.assign(v,bg==="photo"?fitTo(TRUE):{c:[370,630],k:.7});ui()}
// удержание панели — перенести к другому краю (ручки нет)
{let t=0;$("tools").addEventListener("pointerdown",()=>{t=setTimeout(()=>{t=-1;buzz(28);say("Панель можно перенести к любому краю — как сейчас")},MO.longPressMs)});for(const k of["pointerup","pointercancel","pointerleave"])$("tools").addEventListener(k,()=>clearTimeout(t));$("tools").addEventListener("click",e=>{if(t===-1){t=0;e.stopPropagation();e.preventDefault()}},true)}
setTheme("dark");document.documentElement.style.setProperty("--slow",MO.durSlow+"ms");reset();
window.__t={net:x=>{net=x;ui()},big:x=>{document.documentElement.style.setProperty("--fs",x);ui()},ui,view0:()=>{tool="view";sel=null;ui()},aimY:()=>(C[1]-HB)/(H-BOT-HB),link:(x,w)=>{linked=x;if(w)WHO=w;ui()},get S(){return S},get v(){return v},set v(x){v=x;draw()},scr,pho,get C(){return C},get snap(){return snap},get sel(){return sel},get taps(){return taps},set taps(n){taps=n},get anim(){return!!anim},get mode(){return mode},total:()=>total()/FT,TRUE,theme:t=>{setTheme(t);ui()},bg:k=>{bg=k;reset()}};
