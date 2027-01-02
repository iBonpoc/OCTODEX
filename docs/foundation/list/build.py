"""Полный поимённый список GoRix (#5689, этап 0): python3 docs/foundation/list/build.py
Исходники в src/: spisok.md (код, чат «Карточки»), index.csv (съёмка), map.csv и inv.csv (обход), dec.tsv и open.tsv (GitHub), groups.txt (#5667).
Пишет list.csv, decisions.csv, diff.md. Отметки, причины и позиции, проставленные раньше, сохраняются по номеру."""
import csv,re,sys,os,glob,collections
HERE=os.path.dirname(os.path.abspath(__file__))+'/';SRC=HERE+'src/';APP=HERE+'../../../apps/mobile/src/'
rd=lambda f:open(SRC+f).read()
sp=rd('spisok.md');ix=list(csv.DictReader(open(SRC+'index.csv')));mp=list(csv.DictReader(open(SRC+'map.csv')));inv=list(csv.DictReader(open(SRC+'inv.csv')))
A='адрес или файл:строка'
def norm(u):
    u=re.sub(r'[?#].*','',u.split(' ')[0]).rstrip('/') or '/'
    u=re.sub(r':id\b','[id]',u)
    for p in('lead','client','property','job','visit','invoice','receipt','credit-note','expense','purchase-order','suppliers','change-order','catalog','client/files','estimate'):
        m=re.match(rf'^/{p}/([^/]+)$',u)
        if m and m[1] not in('new','edit','import','imports','templates','signature','schedule','plan','index','files'): return f'/{p}/[id]'
    for p,k in(('company/checklist','id'),('company/intake','provider'),('company/modules','key'),('messages','key'),('p','token'),('f','token'),('figures','metric'),('legal','doc'),('reports','id')):
        m=re.match(rf'^/{p}/([^/]+)$',u)
        if m: return f'/{p}/[{k}]'
    return u
rows=[];seen=set()
def add(id,kind,name,where,code,shot,walk,note=''):
    assert id not in seen,id
    seen.add(id);rows.append(dict(zip(H,[id,kind,name,where,code,shot,walk,note,'','','','нет' if kind=='вещь в данных' or name.startswith('карточка: ') else 'да'])))
H=['№','вид','название','где','код или данные','съёмка','обход','расхождение','отметка','причина','позиция','в счёт','объяснение']
yn=lambda b:'есть' if b else 'нет'
# --- экраны
shotU={norm(x[A]) for x in ix if x[A].startswith('/') and x['отметка']!='не снято'};walkU={norm(x['что открылось']) for x in mp if x['что открылось'].startswith('/')}|{norm(x['откуда']) for x in mp if x['откуда'].startswith('/')}
routes={}
for f in glob.glob(APP+'app/**/*.tsx',recursive=True):
    r=f[len(APP)+3:-4];b=os.path.basename(r)
    if b in('_layout','+not-found') or 'design-system' in r: continue
    r=re.sub(r'/\(tabs\)','',r);r=re.sub(r'/index$','',r) or '/'
    if r!='/module/[key]/[screen]': routes[r]=1
for s in re.findall(r'^\s+"?([\w-]+)"?: \(\) => require\("\./',open(APP+'modules/gutters/module.ts' if os.path.exists(APP+'modules/gutters/module.ts') else glob.glob(APP+'modules/gutters/module.ts*')[0]).read(),re.M): routes['/module/gutters/'+s]=1
names={w.split(',')[0]:(n,t) for n,t,w in re.findall(r'^\| (Э\d+) \| (.*?) \| `(.*?)` \|',sp,re.M)}
k=max(int(n[1:]) for n,_ in names.values())
ALIAS={'/estimate/[id]':'/estimate/[id]'}
for r in sorted(set(routes)|set(names),key=lambda r:(int(names[r][0][1:]) if r in names else 999,r)):
    if r in names:n,t=names[r]
    else:k+=1;n,t=f'Э{k}',''
    nt=[] if r in routes else ['в коде адреса нет']
    if r not in names:nt.append('нет в списке по коду')
    if r not in shotU:nt.append('не снят')
    if r not in walkU:nt.append('обход не дошёл')
    add(n,'экран',t or next((x['что на снимке'][:70] for x in ix if x[A].startswith('/') and norm(x[A])==r),'(назвать)'),r,yn(r in routes),yn(r in shotU),yn(r in walkU),'; '.join(nt))
for p,t in(('/catalog','Новая позиция каталога'),('/purchase-order','Новый заказ поставщику'),('/suppliers','Новый поставщик')):
    u=p+'/new'
    if u in shotU|walkU: k+=1;add(f'Э{k}','экран',t,u,'есть, общий с [id]',yn(u in shotU),yn(u in walkU),'нет в списке по коду');routes[u]=1
extraU=sorted(u for u in (shotU|walkU)-set(routes)-set(names) if not re.search(r'zzz|design-system|bench',u))
for u in extraU:
    if re.match(r'^/company/\w+$',u): k+=1;add(f'Э{k}','раздел настроек',u.split('/')[-1],u,'есть',yn(u in shotU),yn(u in walkU),'' if u in walkU and u in shotU else 'есть не во всех источниках')
    else: k+=1;add(f'Э{k}','адрес без экрана','(разобраться)',u,'нет',yn(u in shotU),yn(u in walkU),'в коде адреса нет')
# --- карточки
for n,t,w in re.findall(r'^\| (К\d+) \| (.*?) \| (.*?) \|',sp,re.M):
    u=norm(w.strip('`').split(',')[0]) if '`' in w else ''
    add(n,'карточка',t,w.strip('`'),'есть',yn(u in shotU) if u else 'окно',yn(u in walkU) if u else 'окно','' if not u or (u in shotU and u in walkU) else 'есть не во всех источниках')
# --- окна, меню, вопросы
fl=collections.defaultdict(list)
for x in ix:
    m=re.match(r'(.+\.tsx?):(\d+)$',x[A])
    if m: fl[m[1]].append((int(m[2]),x))
iv=collections.defaultdict(list)
for x in inv:
    m=re.match(r'(.+\.tsx?):(\d+)$',x['файл:строка'])
    if m: iv[m[1]].append((int(m[2]),x))
used=set()
for n,t,c,f,l in re.findall(r'^\| ([ОМВ]\d+) \| (.*?) \| (.*?) \| `(.*?):(\d+)` \|',sp,re.M):
    s=[x for a,x in fl[f] if abs(a-int(l))<=12];w=[x for a,x in iv[f] if abs(a-int(l))<=12 and x['результат'] in('нажат','виден')]
    used|={x[A] for x in s};s=[x for x in s if x['отметка']!='не снято']
    title=t if 'меняется' not in t else '(меняется) '+(s[0]['что на снимке'][:70] if s else c)
    add(n,{'О':'окно','М':'меню','В':'вопрос'}[n[0]],title,f'{f}:{l} · {c}','есть',yn(s),yn(w),'; '.join(([] if s else ['не снято'])+([] if w else ['обход не дошёл'])))
# --- «＋», «⋯», «?» экранов и документы PDF — из съёмки
g=collections.OrderedDict()
for x in ix:
    m=re.search(r'«(＋|⋯|\?)»',x['что на снимке'])
    if x['раздел']=='menus' and m: g.setdefault((m[1],x['что на снимке']),x)
for i,((z,t),x) in enumerate(g.items(),1):
    add(f'Ш{i}',f'меню «{z}»',t,x[A],'есть','есть' if x['отметка']!='не снято' else 'нет','не сверяли','')
pd=collections.OrderedDict((x['что на снимке'],x) for x in ix if x['раздел']=='pdf')
for i,(t,x) in enumerate(pd.items(),1): add(f'Д{i}','документ PDF',t,x[A],'есть','есть','не сверяли','')
# --- вкладки: адреса ?tab= из обхода
tb=collections.defaultdict(set)
for x in mp:
    m=re.match(r'(\S+?)\?(?:.*&)?tab=([\w-]+)',x['что открылось'])
    if m: tb[norm(m[1])].add(m[2])
ct=collections.defaultdict(set)
for f,n,u in(('features/lead/leadSections.ts','LeadSectionKey','/lead/[id]'),('features/client/nextStep.ts','ClientSectionKey','/client/[id]'),('features/job/sections.ts','JobSectionKey','/job/[id]'),('modules/gutters/view/ViewScreen.tsx','MSection','/module/gutters/view'),('features/moneyTabs.tsx','MoneyTab','«Деньги»')):
    ct[u]=set(re.findall(r'"(\w+)"',re.search(rf'export type {n} = (.*?);',open(APP+f).read(),re.S)[1]))
i=0
for u in sorted(set(tb)|set(ct)):
    for v in sorted(tb[u]|ct[u]): i+=1;c=v in ct[u];w=v in tb[u];add(f'Т{i}','вкладка',v,u,yn(c),'не сверяли',yn(w),'' if c and (w or v=='overview') else ('обход не дошёл' if c else 'только в обходе, назвать'))
# --- что уходит людям
nk=set(re.findall(r'"([a-z_]+\.[a-z_]+)"',re.search(r'export type NoticeKind =(.*?);',open(APP+'data/types.ts').read(),re.S)[1]))
mig=''.join(open(f).read() for f in sorted(glob.glob(HERE+'../../../supabase/migrations/*.sql')))
dbk=set(re.findall(r"'([a-z_]+\.[a-z_]+)'",re.findall(r'notifications_kind_check\s+check \(kind in \((.*?)\)\)',mig,re.S)[-1]))
pk=set(re.findall(r"'((?:lead|visit|estimate|deposit|payment|invoice)\.[a-z_]+)'",''.join(open(f).read() for f in glob.glob(HERE+'../../../supabase/migrations/*.sql') if 'push_outbox' in open(f).read())))
i=0
for v in sorted(nk|dbk): i+=1;add(f'У{i}','уведомление в приложении',v,'колокольчик',yn(v in nk),'не сверяли','не сверяли','' if v in nk and v in dbk else ('только в приложении' if v in nk else 'только в базе'))
for v in sorted(pk): i+=1;add(f'У{i}','push на телефон',v,'телефон','есть','не сверяли','не сверяли','')
ru=open(APP+'i18n/ru.ts').read();i=0
for v in re.findall(r'"w6\.msg\.tpl\.\w+": "([^"]+)"',ru): i+=1;add(f'П{i}','готовый текст SMS и письма',v,'«Новое сообщение»','есть','не сверяли','не сверяли','')
for v in sorted(set(re.findall(r"'(signed_copy|credit_note|change_order_invoice)'",mig))): i+=1;add(f'П{i}','письмо клиенту само',v,'email_outbox','есть','не сверяли','не сверяли','')
# --- вещи: типы приложения × таблицы базы × словарь 04
ty=set(re.findall(r'^export interface ([A-Z]\w+)',open(APP+'data/types.ts').read(),re.M))
tables=set(re.findall(r'create table (?:if not exists )?(?:public)\.([a-z_]+)',mig))
doc=set(re.findall(r'^### ([A-Z]\w+)',open(HERE+'../../04-domain-model.md').read(),re.M))
S=lambda w:re.sub(r'(?<!^)([A-Z])',r'_\1',w).lower()
def pl(w): return w[:-1]+'ies' if w.endswith('y') and not w.endswith(('ay','ey')) else w+('es' if w.endswith(('s','x','ch')) else 's')
same={'Person':'contacts','Member':'memberships','Source':'lead_sources','Notice':'notifications','Photo':'files','FileItem':'files','TemplateItem':'visit_checklist_items','Contact':'contacts','Membership':'memberships','LeadSource':'lead_sources','Notification':'notifications','File':'files','EstimateDoc':'estimate_versions'}
ent=collections.defaultdict(lambda:[0,0,0]);key=lambda w:same.get(w) or pl(S(w))
for w in sorted(ty):ent[key(w)][0]=w
for w in sorted(tables):ent[w][1]=w
for w in sorted(doc):ent[key(w)][2]=w
for i,w in enumerate(sorted(ent),1):
    a,b,c=ent[w];nt=['только в одном источнике'] if sum(map(bool,(a,b,c)))==1 else []
    add(f'Д-{i}','вещь в данных',a or c or b,w,yn(a),'база: '+yn(b),'словарь: '+yn(c),'; '.join(nt))
# --- состояния: тосты, пусто, ошибки — по файлу
st=collections.Counter(re.match(r'(.+\.tsx?):',x[A])[1] for x in {y[A]:y for y in ix}.values() if x['раздел'].startswith('states') and re.match(r'.+\.tsx?:\d+$',x[A]) and x[A] not in used)
for i,(f,n) in enumerate(sorted(st.items()),1): add(f'С{i}','состояния файла',f'тосты, пусто, ошибки, подсказки: {n}',f,'есть','есть','не сверяли','')
# --- сохранить прежние отметки
old={}
if os.path.exists(HERE+'list.csv'): old={r['№']:r for r in csv.DictReader(open(HERE+'list.csv'))}
for r in rows:
    o=old.get(r['№'])
    if o and o['где'].split(':')[0]==r['где'].split(':')[0]:
        for c in('отметка','причина','позиция','объяснение'): r[c]=o.get(c,'')
w=csv.DictWriter(open(HERE+'list.csv','w',newline=''),H,lineterminator='\n');w.writeheader();w.writerows(rows)
# --- решения
D=[];
for l in rd('dec.tsv').strip().split('\n'):
    n,s,d,t=l.split('\t',3);D.append(['#'+n,d,t,'задача «решение»','',''])
day='';dd=re.compile(r'(\d\d\.\d\d\.20\d\d|\d\d?[–-]\d\d\.\d\d\.20\d\d)')
for i,l in enumerate(open(HERE+'../../notes/review-v2/founder-answers-1.md').read().split('\n'),1):
    if l.startswith('#'): m=dd.search(l);day=m[1] if m else day
    elif re.match(r'^(- |\d+\. |\| )',l) and ('«' in l or 'решен' in l.lower()) and len(l)>40: D.append([f'ж{i}',day,re.sub(r'\*\*','',l)[:170].strip('|- '),'журнал основателя','',''])
od={}
if os.path.exists(HERE+'decisions.csv'): od={r[0]:r for r in csv.reader(open(HERE+'decisions.csv'))}
for d in D:
    if d[0] in od: d[4:6]=od[d[0]][4:6]
w=csv.writer(open(HERE+'decisions.csv','w',newline=''),lineterminator='\n');w.writerow(['№','дата','решение','откуда','чего касается','где учтено']);w.writerows(D)
# --- задачи
op={l.split('\t')[0]:l.split('\t') for l in rd('open.tsv').strip().split('\n')};gr=set(re.findall(r'#(\d{2,5})',rd('groups.txt')))
un=sorted((n for n in op if n not in gr),key=int)
# --- сводка
bad=lambda r:not r.get('объяснение') and re.search('нет в списке|адреса нет|только в',r['расхождение'])
C=collections.Counter(r['вид'] for r in rows);R=collections.Counter(r['вид'] for r in rows if bad(r));G=collections.Counter(r['вид'] for r in rows if r['расхождение'] and not r.get('объяснение') and not bad(r))
CN=[r for r in rows if r['в счёт']=='да'];DONE=[r for r in CN if r['отметка'] in('разобрано','убираем','после запуска')]
out=['# Полный список: сверка источников','','Статус: этап 0, считает `list/build.py` · не править руками.','',f'**Разобрано {len(DONE)} из {len(CN)}.** В счёт не идут: «вещи в данных» (их разбирает позиция «Вещи») и экраны, которые уже названы карточкой.','','| Вид | Строк | Источники спорят | Снимали или обходили не всё |','|---|---|---|---|']+[f'| {k} | {v} | {R[k]} | {G[k]} |' for k,v in C.items()]+[f'| **Всего** | **{len(rows)}** | **{sum(R.values())}** | **{sum(G.values())}** |','',f'Решений основателя: {len(D)}. Открытых задач: {len(op)}, из них вне групп #5667: {len(un)}'+(' — '+', '.join('#'+n for n in un[:40]) if un else '')+'.','','## Расхождения','','| № | Вид | Что | Где | Что не так |','|---|---|---|---|---|']
out+=[f"| {r['№']} | {r['вид']} | {r['название'][:80].replace('|','/')} | `{r['где'][:80]}` | {r['расхождение']} |" for r in rows if r['расхождение'] and not r.get('объяснение') and r['вид']!='вещь в данных']
open(HERE+'diff.md','w').write('\n'.join(out)+'\n')
print(dict(C));print('спорят',dict(R),'не дошли',dict(G),'счёт',len(DONE),len(CN));print('решений',len(D),'задач',len(op),'вне групп',len(un))
