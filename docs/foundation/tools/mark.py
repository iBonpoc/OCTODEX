"""Отметить строки списка разобранными: python3 docs/foundation/tools/mark.py <позиция> <№ № …>. Потом list/build.py."""
import csv,sys
P='docs/foundation/list/list.csv';R=list(csv.DictReader(open(P)));want=set(sys.argv[2:]);have={r['№'] for r in R}
assert want<=have,want-have
for r in R:
    if r['№'] in want and not r['отметка']: r['отметка']='разобрано';r['причина']='passports/';r['позиция']=sys.argv[1]
w=csv.DictWriter(open(P,'w'),R[0].keys());w.writeheader();w.writerows(R);print(len(want))
