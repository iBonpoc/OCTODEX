"""Лист для основателя: одна карточка — одна страница, «сейчас» слева, «будет» справа. python3 sheet.py <описание.json> <папка снимков сейчас> <папка будет> <куда.png>"""
import json,sys,base64,os,html,subprocess,tempfile
spec=json.load(open(sys.argv[1]));now,fut,out=sys.argv[2:5]
def img(d,f):
    return 'data:image/png;base64,'+base64.b64encode(open(os.path.join(d,f),'rb').read()).decode()
def cell(d,x):
    if not x: return '<div class="c none">нет</div>'
    f,cap=x;return f'<div class="c"><img src="{img(d,f)}"><p>{html.escape(cap)}</p></div>'
rows=''.join(f'<section><h2>{html.escape(r["t"])}</h2><div class="r"><div class="side">{"".join(cell(now,x) for x in r["now"])}</div><div class="side f">{"".join(cell(fut,x) for x in r["fut"])}</div></div></section>' for r in spec['rows'])
lists=''.join(f'<div><h3>{html.escape(k)}</h3><ul>{"".join("<li>"+html.escape(i)+"</li>" for i in v)}</ul></div>' for k,v in spec['lists'].items())
H=f'''<meta charset=utf8><style>*{{box-sizing:border-box;margin:0}}body{{background:#101113;color:#f2f2f2;font:26px/1.35 Inter,Arial,sans-serif;padding:48px;width:{spec.get("w",1900)}px}}h1{{font-size:60px}}h2{{font-size:36px;margin:52px 0 18px}}h3{{font-size:32px;color:#e3c35f;margin-bottom:12px}}.hd,.r{{display:grid;grid-template-columns:{spec.get("cols","1fr 1fr")};gap:48px}}.hd{{margin-top:28px;font-size:40px;font-weight:700}}.hd div:last-child{{color:#e3c35f}}.side{{display:flex;gap:24px;align-items:flex-start}}.c{{width:390px;flex:none}}.c img{{width:390px;display:block;border:1px solid #55585e;border-radius:14px}}.c p{{margin-top:12px}}.none{{color:#8b8e94}}.l{{display:grid;grid-template-columns:repeat(4,1fr);gap:36px;margin-top:56px;border-top:1px solid #55585e;padding-top:32px}}li{{margin:0 0 10px 22px}}</style><h1>{html.escape(spec["title"])}</h1><div class=hd><div>Сейчас</div><div>Будет</div></div>{rows}<div class=l>{lists}</div>'''
t=tempfile.NamedTemporaryFile('w',suffix='.html',delete=False);t.write(H);t.close()
js=f'''const{{chromium}}=require(process.env.PW);(async()=>{{const b=await chromium.launch();const p=await b.newPage({{viewport:{{width:{spec.get("w",1900)},height:900}}}});await p.goto("file://{t.name}");await p.waitForTimeout(400);await p.screenshot({{path:{json.dumps(os.path.abspath(out))},fullPage:true}});await b.close()}})()'''
subprocess.run(['node','-e',js],check=True,env={**os.environ,'PW':os.path.abspath(os.path.join(os.path.dirname(__file__),'../../../node_modules/playwright'))})
