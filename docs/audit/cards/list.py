"""Таблица нажатий из map/<имя>.json: python3 list.py <папка map> <имя>"""
import json,sys
d=json.load(open(f'{sys.argv[1]}/{sys.argv[2]}.json'))
for r in d['rows']:
    t=' > '.join((p['name'] or p['tid'])[:60] for p in r['trail'])
    if 'error' in r: print('НЕ ВЫШЛО |',t,'|',r['error']);continue
    a=r['after'];new=[p['name'][:45] for p in a['press']] if a['kind'] in('меню','окно') else []
    print(r['file'],'|',t,'=>',a['kind'],'|',r['url'],'|',a['title'],'|',';'.join(map(str,a['opened']+r['ext']))[:90],'|',a['toast'][:70],'|',' / '.join(new)[:300], '| ФАЙЛ' if r['chooser'] else '')
