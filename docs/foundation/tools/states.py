"""Строки «тосты, пусто, ошибки»: python3 docs/foundation/tools/states.py → passports/states.md.
Исходник — passports/src/states.csv: №, место (файл:строка на main 48d270b), вид, текст, когда, правило, вердикт, что исправить. «оставить» — по правилу из 00-common.md."""
import csv,collections
D='docs/foundation/passports/';R=list(csv.DictReader(open(D+'src/states.csv')))
G=collections.OrderedDict()
for r in R: G.setdefault(r['№'],[]).append(r)
bad=[r for r in R if r['вердикт']=='исправить']
t=open(D+'src/states-head.txt').read().replace('{N}',str(len(R))).replace('{F}',str(len(G))).replace('{B}',str(len(bad)))
for k,v in G.items():
    b=[r for r in v if r['вердикт']=='исправить'];f=v[0]['место'].rsplit(':',1)[0]
    if not b: continue
    t+=f'\n**{k} · `{f}`** — мест {len(v)}, исправить {len(b)}\n\n| Строка | Сейчас | Правило | Что исправить |\n|---|---|---|---|\n'
    for r in b: t+='| '+' | '.join(x.replace('|','/') for x in (r['место'].rsplit(':',1)[1],r['текст'],r['правило'],r['что исправить']))+' |\n'
ok=[k for k,v in G.items() if all(r['вердикт']=='оставить' for r in v)]
t+='\n**Всё по правилу, менять нечего:** '+' · '.join(ok)+'.\n'
open(D+'states.md','w').write(t);print(len(R),'мест,',len(bad),'исправить,',len(G),'файлов')
# --- справки «?»: src/help.csv → help.md
H=list(csv.DictReader(open(D+'src/help.csv')));t=open(D+'src/help-head.txt').read()+'| № | Где | О чём | Строк | Ссылки сейчас | Вердикт | Что исправить |\n|---|---|---|---|---|---|---|\n'
for r in H: t+='| '+' | '.join(r[k].replace('|','/') for k in('№','заголовок','о чём','строк','ссылки'))+f" | **{r['вердикт']}** | {r['что исправить'] or '—'} |\n"
open(D+'help.md','w').write(t);print(len(H),'справок, исправить',sum(r['вердикт']=='исправить' for r in H))
