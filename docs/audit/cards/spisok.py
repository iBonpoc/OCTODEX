"""Поимённый список карточек, экранов и окон: python3 spisok.py <titles.json> <куда.md>. Экраны — src/app и экраны модуля, окна — по коду (Sheet, Modal, PickerSheet, FullscreenOverlay, Menu, вопрос useConfirm)."""
import re,os,json,sys,glob
SRC='apps/mobile/src';ru=dict(re.findall(r'^\s*"([^"]+)":\s*"((?:[^"\\]|\\.)*)"',open(SRC+'/i18n/ru.ts').read(),re.M))
titles=json.load(open(sys.argv[1]));wins=[];asks=[];menus=[]
def words(seg):
    k=re.findall(r'\bt\w*\(\s*(?:[^"()]*?\?\s*)?"([\w.]+)"(?:\s*:\s*"([\w.]+)")?',seg);o=[]
    for p in k:
        for q in p:
            if q and q in ru and ru[q] not in o:o.append(ru[q])
    return o
def attr(s,i,name):
    m=re.search(name+r'=(\{|")',s[i:i+1500])
    if not m: return ''
    j=i+m.end()-1
    if s[j]=='"': return s[j+1:s.index('"',j+1)]
    d=0
    for k in range(j,min(len(s),j+900)):
        d+=(s[k]=='{')-(s[k]=='}')
        if d==0: return s[j+1:k]
    return ''
def tag_end(s,i):
    d=0
    for k in range(i,len(s)):
        d+=(s[k] in '{(')-(s[k] in '})')
        if s[k]=='>' and d==0 and s[k-1]!='=': return k
    return i+1500
for f in sorted(glob.glob(SRC+'/**/*.tsx',recursive=True)):
    if '/ui/' in f or 'design-system' in f or 'designSystem' in f or '/showcase/' in f: continue
    s=open(f).read()
    fn=[(m.start(),m.group(1) or m.group(2)) for m in re.finditer(r'(?:^|\n)(?:export )?(?:default )?function (\w+)|(?:^|\n)(?:export )?const ([A-Z]\w+) = ',s)]
    own=lambda p:next((n for q,n in reversed(fn) if q<=p),'')
    for m in re.finditer(r'<(Sheet|Modal|PickerSheet|FullscreenOverlay|Menu|StatusMenu)\b',s):
        e=tag_end(s,m.start());head=s[m.start():e+1]
        t=attr(head,0,'title') or attr(head,0,'accessibilityLabel');w=words(t) or ([t] if t and not re.search(r'[({?.]|^\w+$',t) else [])
        rec=(' / '.join(w) if w else '',own(m.start()),f"{f[len(SRC)+1:]}:{s.count(chr(10),0,m.start())+1}",m.group(1))
        (menus if 'Menu' in m.group(1) else wins).append(rec)
    for m in re.finditer(r'\bawait (?:ask|confirm)\w*\(\s*\{|\b(?:ask|confirm)\(\{\s*\n?\s*title',s):
        seg=s[m.start():m.start()+500];t=re.search(r'title:\s*([^\n]+)',seg)
        asks.append((' / '.join(words(t.group(1))) if t else '',own(m.start()),f"{f[len(SRC)+1:]}:{s.count(chr(10),0,m.start())+1}",'вопрос'))
C=['Лид','Клиент','Адрес','Замер (Gutters)','Смета','Изменение заказа','Работа','Выезд','Счёт','Оплата и чек','Кредит-нота (возврат)','Расход','Заказ поставщику','Поставщик','Позиция каталога','Шаблон сметы','Чек-лист (шаблон)','Задача','Переписка','Звонок','Сотрудник','Фото и файлы','Страница клиента /p/']
W=['окно над «Задачами», лидом, клиентом','окно и строка в «Сообщениях»']
at={'Лид':'/lead/[id]','Клиент':'/client/[id]','Адрес':'/property/[id]','Замер (Gutters)':'/module/gutters/view','Смета':'/estimate/[id], черновик — /estimate/new?id=','Изменение заказа':'/change-order/[id]','Работа':'/job/[id]','Выезд':'/visit/[id]','Счёт':'/invoice/[id]','Оплата и чек':'/receipt/[id]','Кредит-нота (возврат)':'/credit-note/[id]','Расход':'/expense/[id]','Заказ поставщику':'/purchase-order/[id]','Поставщик':'/suppliers/[id]','Позиция каталога':'/catalog/[id]','Шаблон сметы':'своего адреса нет, строка в /estimate/templates','Чек-лист (шаблон)':'/company/checklist/[id]','Задача':'своего адреса нет, окно','Переписка':'/messages/[key]','Звонок':'своего адреса нет, окно и событие в ленте','Сотрудник':'своего адреса нет, окно в /team','Фото и файлы':'/client/files/[id]','Страница клиента /p/':'/p/[token]'}
L=['# Список: карточки, экраны, окна','','Статус: факты, без предложений · #5151, #5689 · по коду `main` febfb86. Номера постоянные, новые добавляются в конец: К — карточка, Э — экран, О — окно, М — меню, В — вопрос «да / нет».','','## Карточки','','| № | Карточка | Адрес |','|---|---|---|']
L+=[f'| К{i} | {c} | `{at[c]}` |' if at[c][0]=='/' else f'| К{i} | {c} | {at[c]} |' for i,c in enumerate(C,1)]
L+=['','Записи, у которых нет ни своего экрана, ни своей строки здесь: заметка, метка, аванс, возврат денег, приглашение, источник лида, тип работы, направление — они живут в окнах ниже.','',f'## Экраны ({len(titles)})','','| № | Название | Адрес |','|---|---|---|']
REC={at[c]:'карточка: '+c for c in C}|{'/estimate/[id]':'карточка: Смета','/module/gutters/view':'карточка: Замер (Gutters)','/module/gutters/draw':'Холст чертежа','/company/[section]':'Раздел настроек компании','/figures/[metric]':'Разбор цифры с «Главной»','/reports/[id]':'Отчёт','/legal/[doc]':'Правовой текст','/company/modules/[key]':'Модуль','/company/intake/[provider]':'Подключение площадки','/f/[token]':'Форма заявки для клиента','/plan':'Календарь','/':'переадресация на начало','/auth/company':'Создание компании при входе'}
L+=[f'| Э{i} | {REC.get(r) or t or "—"} | `{r}` |' for i,(r,t) in enumerate(titles,1)]
def tab(n,p,xs,note=''):
    L.extend(['',f'## {n} ({len(xs)})',note,'| № | Заголовок | Компонент | Где в коде |','|---|---|---|---|'] if note else ['',f'## {n} ({len(xs)})','','| № | Заголовок | Компонент | Где в коде |','|---|---|---|---|'])
    L.extend(f'| {p}{i} | {(a or "(заголовок меняется)").replace("|","/")} | {b} | `{c}` |' for i,(a,b,c,_) in enumerate(xs,1))
tab('Окна','О',wins);tab('Меню','М',menus);tab('Вопросы','В',asks)
L+=['','«⋯» и «＋» на карточках рисует общий компонент шапки, поэтому в списке меню их нет: состав — в `facts/<карточка>.md`. Витрина дизайн-системы не входит.','']
open(sys.argv[2],'w').write('\n'.join(L));print(len(titles),len(wins),len(menus),len(asks),sum(1 for x in wins if not x[0]))
