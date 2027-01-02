"""now/*.csv и future/*.csv из map.cjs: python3 table.py <папка map> <куда>"""
import csv,json,sys,glob,os,re
src,dst=sys.argv[1:3];os.makedirs(dst,exist_ok=True)
uid=re.compile(r'[0-9a-f]{8}-[0-9a-f-]{27}')
for f in sorted(glob.glob(src+'/*.json')):
    d=json.load(open(f));out=[]
    for r in d['rows']:
        if not r['trail']: continue
        t=[(p['name'] or p['tid']) for p in r['trail']]
        if 'error' in r: out.append([' → '.join(t[:-1]) or 'карточка',t[-1],'не нажалось: '+r['error'],'','','','']);continue
        a=r['after'];same=r['url']==r['beforeUrl']
        items=' / '.join(dict.fromkeys(p['name'] for p in a['press'] if p['name']!='Закрыть')) if a['kind'] in('меню','окно') else ''
        ext=[u for u in a['opened']+r['ext'] if not u.startswith('http://127')]
        what=a['kind'] if a['kind']!='экран' else ('выбор файла' if r['chooser'] else 'наружу' if ext else 'то же место' if same else 'экран')
        out.append([' → '.join(t[:-1]) or 'карточка',t[-1],what,(a['title'] if a['kind']=='окно' or what=='экран' else '').strip('· '),uid.sub('<id>',r['url']),'; '.join(filter(None,[items[:400],a['toast'],' '.join(ext)[:120]])),(lambda b:'' if not b else 'нет кнопки' if not b['by'] else b['by']+' → '+uid.sub('<id>',b['url']))(r.get('back'))])
    out.sort()
    w=csv.writer(open(f'{dst}/{d["name"]}.csv','w'));w.writerow(['откуда','нажал','открылось','заголовок','адрес','внутри / тост / наружу','назад: кнопка → куда']);w.writerows(out);print(d['name'],len(out))
