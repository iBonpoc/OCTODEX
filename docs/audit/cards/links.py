"""svyazi.md из links.json (его пишет facts.py): python3 links.py <links.json> <куда>"""
import json,sys
d=json.load(open(sys.argv[1]));out=sys.argv[2]
C=['Лид','Клиент','Адрес','Замер (Gutters)','Смета','Изменение заказа','Работа','Выезд','Счёт','Оплата и чек','Кредит-нота (возврат)','Расход','Заказ поставщику','Поставщик','Позиция каталога','Шаблоны смет','Чек-лист (шаблон)','Задача','Переписка','Звонок','Сотрудник','Фото и файлы','Страница клиента /p/']
L={(a,b):s for a,b,s in d['links']}
def via(s,n=3):
    x=list(dict.fromkeys((f+' → ' if f!='карточка' else '')+e for f,e,_ in s));return '; '.join(x[:n]).replace('|','/')+(f' и ещё {len(x)-n}' if len(x)>n else '')
def back(s):
    if any(b!='не проверено' for *_,b in s): s=[x for x in s if x[2]!='не проверено']
    bad=sorted({b for _,_,b in s if 'туда же' not in b or 'не та же' in b});return 'туда, откуда пришёл' if not bad else '; '.join(bad[:3])+('' if len(bad)<4 else f' и ещё {len(bad)-3}')
T=open(__file__.replace('links.py','svyazi.head.txt')).read().rstrip()+'\n\n'
T+='## 2. Переходы между карточками\nЧто снято нажатием. «Обратно» — есть ли на той карточке переход сюда.\n\n| Из | В | Через что | «Назад» ведёт | Обратно |\n|---|---|---|---|---|\n'
for a in C:
    for b in C:
        if a!=b and (a,b) in L: T+=f'| {a} | {b} | {via(L[(a,b)])} | {back(L[(a,b)])} | {"есть" if (b,a) in L else "не найден"} |\n'
T+='\n## 3. Переходы в формы, разделы и холст\n\n| Из | Куда | Через что | «Назад» ведёт |\n|---|---|---|---|\n'
for a in C+['Экраны Gutters','Формы «новый…»']:
    for (x,b),s in L.items():
        if x==a and b not in C: T+=f'| {a} | {b} | {via(s)} | {back(s)} |\n'
T+='\n## 4. Та же карточка, другая запись\n\n| Карточка | Через что |\n|---|---|\n'
for a in C:
    if (a,a) in L: T+=f'| {a} | {via(L[(a,a)],6)} |\n'
inn={b for (a,b) in L if a in C and b!=a};no=[c for c in C if c not in inn]
T+='\n## 5. Карточки, на которые с других карточек перехода не найдено\n'+(', '.join(no) or 'нет')+'.\n'
if d['missing']: T+='\nНе снято: '+', '.join(d['missing'])+'.\n'
open(out,'w').write(T);print(len(L))
