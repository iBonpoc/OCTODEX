"""Факты «как сейчас» из map.cjs: python3 facts.py <папка map> <куда>. Пишет <карточка>.md по каждой карточке и svyazi.csv (переходы между карточками)."""
import json,glob,os,re,csv,sys
from collections import OrderedDict,defaultdict
src,dst=sys.argv[1:3];os.makedirs(dst,exist_ok=True)
CARDS=OrderedDict([('lead','Лид'),('client','Клиент'),('property','Адрес'),('measure','Замер (Gutters)'),('est','Смета'),('change-order','Изменение заказа'),('job','Работа'),('visit','Выезд'),('invoice','Счёт'),('receipt','Оплата и чек'),('credit-note','Кредит-нота (возврат)'),('expense','Расход'),('po','Заказ поставщику'),('supplier','Поставщик'),('catalog-item','Позиция каталога'),('templates','Шаблоны смет'),('checklist','Чек-лист (шаблон)'),('tasks','Задача'),('messages','Переписка'),('calls','Звонок'),('team','Сотрудник'),('files','Фото и файлы'),('portal','Страница клиента /p/'),('g','Экраны Gutters'),('new','Формы «новый…»')])
STATE={'lead-new':'новый','lead-mid':'смета отправлена','lead-booked':'записан на оценку','lead-closed':'проигран','client-new':'новый, пустой','client-mid':'в работе','client-two':'просроченный счёт и ещё одна работа','client-done':'работа закончена, долг','client-archived':'в архиве','client-noservice':'не обслуживаем','measure-draft':'пустой, без клиента','measure-mid':'чертёж есть, сметы нет','measure-est':'смета — черновик','measure-signed':'смета подписана','measure-resend':'смета изменена после отправки','measure-countersign':'смета ждёт подписи компании','measure-after':'чертёж изменён после подписи','est-draft':'черновик','est-sent':'отправлена','est-signed':'подписана','est-countersign':'ждёт подписи компании','est-declined':'отклонена','est-expired':'срок вышел','est-measured':'отправлена, сделана из замера','lead-measured':'с замером','client-linked':'есть лид, задача, звонок, кредит-нота','job-measured':'смета из замера','job-new':'запланирована (JOB-0006)','job-mid':'запланирована, есть выезды и оплата','job-done':'завершена','change-order':'согласовано','change-order-sent':'отправлено','visit':'запланирован','visit-working':'идёт работа','visit-done':'завершён','visit-inspection':'выезд на оценку','invoice-deposit':'депозит, оплачен','invoice-unpaid':'ждёт оплаты','invoice-paid':'оплачен','invoice-overdue':'просрочен','credit-note':'закрыта','credit-note-open':'открыта','po-draft':'черновик','client-dup':'есть возможный дубль','g-start':'Э93 Замер gutter','g-new':'Э85 Новый замер','g-settings':'Э86 Настройки Gutters','g-settings-gutter':'Э89 Gutter','g-settings-downspout':'Э87 Downspout','g-settings-hangers':'Э90 Крепления','g-settings-measure':'Э91 Замер','g-settings-estimate':'Э88 Смета и закупка','g-settings-more':'Э92 Дополнительно','new-catalog':'Э84 Новая позиция','new-po':'Э94 Новый заказ','new-supplier':'Э95 Новый поставщик','po-sent':'отправлен'}
ROUTES=[(r'^/lead/new','форма: новый лид'),(r'^/lead/','Лид'),(r'^/client/edit','форма: данные клиента'),(r'^/client/files','Фото и файлы'),(r'^/client/import','импорт клиентов'),(r'^/client/','Клиент'),(r'^/property/','Адрес'),(r'^/module/gutters/view','Замер (Gutters)'),(r'^/module/gutters/draw','холст чертежа'),(r'^/module/','раздел модуля Gutters'),(r'^/estimate/templates','Шаблоны смет'),(r'^/estimate/new','редактор сметы'),(r'^/estimate/','Смета'),(r'^/change-order/','Изменение заказа'),(r'^/job/new','форма: новая работа'),(r'^/job/(schedule|plan)','форма: выезд, план'),(r'^/job/','Работа'),(r'^/visit/','Выезд'),(r'^/invoice/','Счёт'),(r'^/receipt/','Оплата и чек'),(r'^/credit-note/','Кредит-нота (возврат)'),(r'^/expense/new','форма: новый расход'),(r'^/expense/','Расход'),(r'^/purchase-order/','Заказ поставщику'),(r'^/suppliers/','Поставщик'),(r'^/catalog/','Позиция каталога'),(r'^/company/checklist/','Чек-лист (шаблон)'),(r'^/messages/','Переписка'),(r'^/p/','Страница клиента /p/')]
def where(u):
    p=u.split('?')[0]
    for r,n in ROUTES:
        if re.match(r,p): return n
    return 'раздел '+p
uid=re.compile(r'[0-9a-f]{8}-[0-9a-f-]{27}|\b(?:[clejvixp]|pay)\d+b?\b|(?:co|cn|po|gm)-demo-\d+')
def short(n,l=70):
    n=n.replace('|','/');return n if len(n)<=l else n[:l].rsplit(' ',1)[0]+'…'
NAMES=['Sarah Mitchell','David Kim','Linda Alvarez','Robert Chen','Maria Gonzalez',"James O'Connor",'Emily Park','Olivia Grant','Kevin Brooks','Angela Rossi','Tom Becker','Nina Patel']
def anon(n,title):
    if title=='Клиент' or title=='Лид' or title.startswith('Замер'):
        for x in NAMES: n=n.replace(x,'имя')
    return re.sub(r'^Маршрут: .*','Маршрут: адрес',n)
ORDER=lambda d:(d['role'] in('tech','dispatcher'),{'mid':0,'est':0,'sent':0}.get(d['name'].split('-')[-1],1))
def kname(n):  # имя без дат, сумм и номеров — чтобы одна кнопка в разных состояниях была одной строкой
    return re.sub(r'[\d$.,:#%+-]+','',n.split(' · ')[0])[:40].strip().lower()
DAYS=r'^(пн|вт|ср|чт|пт|сб|вс)'
card_of=lambda n0: next(k for k in sorted(CARDS,key=len,reverse=True) if (n:=n0.split('@')[0])==k or n.startswith(k+'-'))
by=defaultdict(list)
for f in sorted(glob.glob(src+'/*.json')):
    d=json.load(open(f));by[card_of(d['name'])].append(d)
links=defaultdict(set);missing=[c for c in CARDS if c not in by]
for c,title in CARDS.items():
    if c not in by: continue
    # роль без доступа перекидывает на главный экран: строки там чужие, карточку роль не видит
    shut=lambda d:2*sum('Нет доступа' in (r['after'].get('toast') or '') for r in d['rows'] if 'after' in r)>len(d['rows'])
    DENY=[R for R,t in(('офис','dispatcher'),('мастер','tech')) if any(d['role']==t and shut(d) for d in by[c])]
    ds=sorted([d for d in by[c] if not shut(d)],key=ORDER);rows=OrderedDict()
    for d in ds:
        for r in d['rows']:
            for q in r['trail']: q['name']=anon(q['name'],title)
            if 'after' in r: r['after']['title']=anon(r['after']['title'],title)
            if 'after' in r:
                for q in r['after']['press']: q['name']=anon(q['name'],title)
    BASE={n:n.replace('-tech','') for n in []}
    TECH={'client-tech':'client-mid','lead-tech':'lead-booked','job-tech':'job-mid','visit-tech':'visit','property-tech':'property','measure-tech':'measure-mid'}
    snapped=defaultdict(lambda: defaultdict(int))
    for d in ds:
        ROLE={'tech':'мастер','dispatcher':'офис'}.get(d['role'],'владелец');tech=ROLE!='владелец'
        st=STATE.get(TECH.get(d['name'],d['name'].split('@')[0]),'обычное')
        snapped[ROLE][st]=max([snapped[ROLE][st]]+[len(r['trail']) for r in d['rows']])
        for r in d['rows']:
            if not r['trail'] or 'error' in r: continue
            t=r['trail'];a=r['after'];last=t[-1];frm=' → '.join(short(p['name'] or p['tid'],45) for p in t[:-1]) or 'карточка'
            if last['tid'].startswith('hdr-bar'): continue  # свёрнутая шапка, до прокрутки не видна
            same=r['url'].split('?')[0]==r['beforeUrl'].split('?')[0]
            ext=[u for u in a['opened']+r['ext'] if not u.startswith('http://127')]
            if r['chooser']: out='выбор файла или камера'
            elif a['kind']=='меню': out='меню: '+' · '.join(dict.fromkeys(p['name'] for p in a['press']))
            elif a['kind']=='окно' and not (r['before']['kind']=='окно' and a['title']==r['before']['title']): out='окно «'+(a['title'] or short(a['text'],60))+'»'
            elif a['kind']=='просмотр': out='просмотр документа'
            elif not same: out=where(r['url'])
            elif r['url']!=r['beforeUrl']: out='вкладка этой карточки'
            else: out='на месте'
            if ext: out+=' + '+', '.join(sorted({'карты' if 'maps' in u else 'звонок' if u.startswith('tel') else 'SMS' if u.startswith('sms') else 'почта' if u.startswith('mailto') else 'печать' if u=='print' else 'другой сайт' for u in ext}))
            if a['toast']: out+=' + тост «'+short(a['toast'].replace(' · ',' / '),60)+'»'
            b=r.get('back')
            if a['kind'] in('меню','окно','просмотр') and same: back='× или мимо окна' if a['kind']!='просмотр' else '×'
            elif b is None: back='—' if same else 'не проверено'
            elif b['by']=='Скрыть': back='не проверено'
            elif not b['by']: back='кнопки нет'
            else:
                to='туда же' if b['url'].split('?')[0]==r['beforeUrl'].split('?')[0] else where(b['url'])
                back=f"{short(b['by'],30)} → {to}"
                if b['url'].split('?')[0]==r['beforeUrl'].split('?')[0] and b['url']!=r['beforeUrl']: back+=' (вкладка не та же)'
            k=(kname(frm),uid.sub('',last['tid']),kname(last['name']),out.split(' + тост')[0].split(':')[0])
            x=rows.setdefault(k,{'frm':frm,'name':short(last['name'] or last['tid']),'out':out,'back':back,'st':[],'who':set(),'n':0})
            x['n']+=1
            if out.startswith('меню: ') and x['out'].startswith('меню: '):
                have=x['out'][6:].split(' · ');x['out']='меню: '+' · '.join(have+[z for z in out[6:].split(' · ') if z not in have])
            if not tech and st not in x['st']: x['st'].append(st)
            x['who'].add(ROLE);x['lv']=len(t)
            if not same: links[(title,where(r['url']))].add((frm,short(last['name'],50),back))
    states=[STATE.get(d['name'],'обычное') for d in ds if d['role'] not in('tech','dispatcher')]
    def whotext(x):
        o=[]
        for R in('владелец','офис','мастер'):
            if R in x['who']: o.append(R)
            elif R in DENY: pass
            elif R in snapped and (not any(z in x['st'] and v>=x['lv'] for z,v in snapped[R].items())): o.append(R+' ?')
            elif R not in snapped: o.append(R+' ?')
        return 'все' if o==['владелец','офис','мастер'] else ', '.join(o)
    # одинаковые строки списка (позиции, пункты) — одной записью
    gen=lambda z: re.sub(r'\d+|[0-9a-f]{8}-[0-9a-f-]+','#',z)
    PARENT=lambda f: re.sub(r'^[^→]*\$[\d,.]+[^→]*(?= →|$)|^Из каталога в «[^»]*»',lambda m:'Из каталога' if m.group(0).startswith('Из каталога') else 'строка позиции' if c=='est' else m.group(0),f)
    seen={}
    for k in list(rows):
        x=rows[k];x['frm']=PARENT(x['frm']);g=(x['frm'],gen(k[1].split('-cat-')[0]) if 'pick' in k[1] or 'cat-' in k[1] else gen(k[1]),gen(re.sub(r'«[^»]*»','«»',x['name'])) if not re.search(r'\$|pick|cat-',x['name']+k[1]) else '$',x['out'].split(' + тост')[0].split(':')[0])
        if g in seen:
            y=seen[g];y['more']=y.get('more',0)+1;y['st']+= [z for z in x['st'] if z not in y['st']];y['who']|=x['who'];del rows[k]
        else: seen[g]=x
    for x in rows.values():
        if x.get('more',0)>1: x['name']+=f" (и ещё {x['more']} таких же)"
    target=defaultdict(list)
    for k,x in rows.items():
        o=x['out'].split(' + тост')[0]
        if o not in('на месте','вкладка этой карточки') and not o.startswith('меню'): target[o].append((x['frm'],x['name']))
    L=[f'# {title}: как сейчас','',f'Статус: факты, без предложений · #5151, #5689 · снято нажатием `map.cjs`, `main` febfb86, демо, веб 390.','',
       f"Состояния: {', '.join(dict.fromkeys(states))}. Роли: {', '.join(R+' ('+', '.join(v)+')' for R,v in snapped.items() if R!='владелец') or 'только владелец'}. «?» — роль в этом состоянии или на этой глубине не снималась.{' Карточка закрыта, открывается главный экран: '+', '.join(DENY)+'.' if DENY else ''} Строк: {len(rows)}.",'']
    def table(t,sel):
        xs=[(k,x) for k,x in rows.items() if sel(x)]
        if not xs: return
        L.extend([f'## {t}','','| Откуда | Элемент | Что открывается | Как вернуться | Когда есть | Кому виден | Туда же ведут |','|---|---|---|---|---|---|---|'])
        for k,x in xs:
            o=x['out'].split(' + тост')[0];oth=[f'{f} → {n}' if f!='карточка' else n for f,n in target.get(o,[]) if (f,n)!=(x['frm'],x['name'])]
            oth=list(dict.fromkeys(short(z,60) for z in oth))
            when='всегда' if len(set(x['st']))==len(set(states)) else ', '.join(x['st']) or '—'
            who=whotext(x)
            L.append('| '+' | '.join([x['frm'],x['name'],x['out'],x['back'],when,who,'; '.join(oth[:4])+(f' и ещё {len(oth)-4}' if len(oth)>4 else '')])+' |')
        L.append('')
    table('На самой карточке',lambda x:x['frm']=='карточка')
    table('Глубже: внутри вкладок, меню и окон',lambda x:x['frm']!='карточка')
    open(f'{dst}/{c}.md','w').write('\n'.join(L));print(title,len(rows))
w=csv.writer(open(f'{dst}/svyazi.csv','w'));w.writerow(['из','в','через что','назад'])
for (a,b),s in links.items():
    for f,n,k in sorted(s): w.writerow([a,b,(f+' → ' if f!='карточка' else '')+n,k])
json.dump({'links':[[a,b,sorted(map(list,s))] for (a,b),s in links.items()],'missing':missing},open(f'{src}/../links.json','w'),ensure_ascii=False)
print('нет данных:',missing)
