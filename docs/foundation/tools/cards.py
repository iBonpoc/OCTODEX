"""Паспорта карточек: python3 docs/foundation/tools/cards.py <папка facts> → passports/<карточка>.md и passports/diff.csv.
Исходник — passports/src/<карточка>.md; строка сверки: имя | образец по фактам | открывает | когда и кому | вердикт | причина | решение.
Проверяет: у каждой нажатой строки facts есть вердикт; у каждого образца есть строка в facts («-» — не нажималось, по коду или тексту экрана)."""
import csv,glob,os,re,sys
facts=sys.argv[1];D='docs/foundation/passports/';V=('оставить','перенести','глубже','убрать','добавить','исправить')
out=[];bad=0
for f in sorted(glob.glob(D+'src/*.md')):
    name=os.path.basename(f)[:-3];src=open(f).read();m=re.search(r'```сверка\n(.*?)```',src,re.S)
    if not m: open(D+name+'.md','w').write(src);continue
    fm=re.search(r'^Факты: ([\w-]+)$',src,re.M).group(1);rows=[];g=''
    for ln in m.group(1).strip().split('\n'):
        if ln.startswith('== '): g=ln[3:];continue
        if not ln.strip(): continue
        p=[x.strip() for x in re.split(r' \| ',ln)];assert len(p) in(6,7),(name,len(p),ln)
        p+=['']*(7-len(p));assert p[4] in V,(name,p[4],ln);rows.append([g]+p)
    fr=[]
    for ln in (open(f'{facts}/{fm}.md') if fm!='нет' else []): # «нет» — нажатием таблицей не снято, по коду и описанию
        c=[x.strip() for x in ln.split('|')]
        if len(c)>8 and c[1] not in('Откуда','---'): fr.append((c[1].replace('карточка','')+' → '+c[2]).removeprefix(' → '))
    miss=[x for x in fr if not any(r[2]!='-' and re.search(r[2],x) for r in rows)]
    idle=[r[1] for r in rows if r[2]!='-' and not any(re.search(r[2],x) for x in fr)]
    t='';pg=None
    for i,r in enumerate(rows,1):
        if r[0]!=pg: t+=f'\n**{r[0]}**\n\n| № | Что | Открывает | Когда, кому | Вердикт | Почему |\n|---|---|---|---|---|---|\n';pg=r[0]
        t+=f'| {i} | {r[1]} | {r[3]} | {r[4]} | **{r[5]}** | {r[6]}{" · решение "+r[7] if r[7] else ""} |\n'
        out.append([name,i,*r[:2],*r[3:]])
    n={v:sum(r[5]==v for r in rows) for v in V}
    s=f'Строк {len(rows)}: '+' · '.join(f'{k} {v}' for k,v in n.items() if v)+f'. Нажатых строк в фактах {len(fr)}, без вердикта {len(miss)}.'
    body=src.replace(m.group(0),s+'\n'+t).replace(f'Факты: {fm}\n','')
    open(D+name+'.md','w').write(body);print(name,s);bad+=len(miss)+len(idle)
    for x in miss[:40]: print('   нет вердикта:',x[:150])
    for x in idle: print('   нет в фактах:',x)
w=csv.writer(open(D+'diff.csv','w'));w.writerow(['карточка','№','группа','элемент','открывает','когда, кому','вердикт','причина','решение']);w.writerows(out)
sys.exit(bool(bad))
