"""Страница ролей для основателя: python3 docs/foundation/tools/roles-page.py <папка снимков roles-walk> → docs/foundation/roles-page.html. Стиль — из plan-page.html, снимки вшиты."""
import base64,io,re,sys
from PIL import Image
src=sys.argv[1];D='docs/foundation/';css=re.search(r'<style>(.*?)</style>',open(D+'plan-page.html').read(),re.S).group(1)
css+='''
.tw{max-width:760px}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:15px;line-height:1.3}
col.w{width:31%}th,td{padding:9px 2px;border-top:1px solid var(--line);text-align:center;vertical-align:middle}
thead th{border:0;vertical-align:bottom;height:132px;font-weight:700}thead th span{writing-mode:vertical-rl;transform:rotate(180deg);display:inline-block}
thead td{border:0}td.s{font-size:12.5px}tbody th{text-align:left;font-weight:600;hyphens:auto;padding-right:6px}td.n{color:var(--mut)}td.y{font-weight:700}td.o b{background:var(--acc);color:var(--on);border-radius:6px;padding:3px 6px;font-weight:700}
tr.g th{padding-top:22px;border:0;color:var(--mut);font-size:15px}
.key{display:grid;gap:6px;margin:16px 0 0}.people{display:grid;gap:30px 36px;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr))}
.man{display:grid;grid-template-columns:118px minmax(0,1fr);gap:16px;align-items:start}.man img{width:118px;border-radius:10px;display:block}.man p{margin-bottom:8px}
ul.sw{margin:0;padding-left:1.2em;display:grid;gap:10px;max-width:66ch}.q{padding:20px 0;border-top:1px solid rgba(28,26,18,.3)}.q:first-of-type{border:0}.q p:last-child{margin:0}
@media(min-width:600px){td.s{font-size:inherit}thead th{height:auto}thead th span{writing-mode:horizontal-tb;transform:none}table{font-size:17px}}
'''
def img(w):
    i=Image.open(f'{src}/{w}/home.jpg').convert('RGB');i=i.crop((0,0,780,min(i.height,1300))).resize((354,int(min(i.height,1300)*354/780)));b=io.BytesIO();i.save(b,'JPEG',quality=70);return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
ROLES=['Владелец','Офис','Продажи','Мастер','Субподрядчик']
T=[('Работа',None),
('Клиенты','всё всё всё свои свои'),('Лиды','всё всё всё свои нет'),('Календарь','всё всё всё свой свой'),('Назна&shy;чает выезды','да да оценку нет нет'),
('Деньги',None),
('Суммы смет','всё всё свои свои нет'),('Берёт оплату','да да депозит да нет'),('Счета и оплаты','всё всё свои нет нет'),('Расходы','всё всё свои свои нет'),('Себесто&shy;имость, прибыль','да да вкл нет нет'),('Отчёты','да да нет нет нет'),
('Компания',None),
('Меняет прайс-лист','да да нет нет нет'),('Подписы&shy;вает за компанию','да вкл вкл нет нет'),('Настройки','да видит нет нет нет'),('Команда, роли','да нет нет нет нет')]
rows=''
for n,v in T:
    if not v: rows+=f'<tr class="g"><th colspan="6" scope="colgroup">{n}</th></tr>';continue
    rows+=f'<tr><th scope="row">{n}</th>'+''.join(f'<td class="{"n" if x=="нет" else "o" if x=="вкл" else "y" if x in("да","всё") else "s" if x in("оценку","депозит") else ""}">{"<b>вкл</b>" if x=="вкл" else x}</td>' for x in v.split())+'</tr>'
P=[('owner','Владелец','Видит, что горит, кто где работает и сколько денег пришло. Может всё.'),
('office','Офис (диспетчер)','Отвечает клиентам, ставит выезды, выставляет счета. Не меняет настройки и команду.'),
('sales','Продажи','Отвечает на лиды, едет на оценку, делает смету, берёт депозит. Денег компании не видит.'),
('tech','Мастер','Куда ехать, что сделать, сколько взять с клиента. Чужих выездов и цен офиса не видит.'),
('sub','Субподрядчик','Ему предлагают выезд, он соглашается или нет. До согласия — только город, время и что сделать. Цен не видит никогда. Это ещё не сделано: пока в настоящей компании он свой выезд не увидит.')]
people=''.join(f'<div class="man"><img src="{img(w)}" width="118" alt="Главная сейчас: {n}"><div><h3>{n}</h3><p>{t}</p></div></div>' for w,n,t in P)
html=f'''<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Кто что видит в GoRix</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap"><style>{css}</style></head><body>
<section class="band"><div class="in"><h1>Кто что видит</h1>
<p>Есть 3 вопроса, они в конце. Таблица собрана из решений ноября и ваших слов от 2 января. Это то, как должно быть; в приложении готово ещё не всё.</p>
<div class="tw"><table><colgroup><col class="w"><col><col><col><col><col></colgroup><thead><tr><td></td>{''.join(f'<th scope="col"><span>{r}</span></th>' for r in ROLES)}</tr></thead><tbody>{rows}</tbody></table></div>
<div class="key"><p><b>Свои</b> — только то, что ему поручили или что он сделал сам.</p><p><b>Вкл</b> — по умолчанию нет, но вы можете включить этому человеку.</p><p><b>Администратор</b> может всё, что владелец, кроме пяти вещей: подключить приём карт, выгрузить отчёты в файл, дать право подписи, отключить другого администратора, передать компанию.</p></div>
</div></section>
<section class="band alt"><div class="in"><h2>Зачем каждый открывает приложение</h2><p>Снимок рядом — первый экран сейчас, в демо.</p><div class="people">{people}</div></div></section>
<section class="band"><div class="in"><h2>Роль — готовый набор, дальше переключатели</h2>
<p>Выбираете роль, и всё уже настроено. Нужно иначе для одного человека — открываете его в «Команде» и включаете или выключаете. Восемь переключателей, не больше. Для сравнения: в Jobber таких разделов 17, в Housecall Pro до 14.</p>
<ul class="sw"><li>Видит себестоимость и прибыль</li><li>Подписывает за компанию</li><li>Видит цены в смете</li><li>Делает сметы</li><li>Принимает оплату</li><li>Ведёт счета</li><li>Видит календарь всех</li><li>Ездит на выезды</li></ul>
<p style="margin-top:16px">Сейчас в приложении есть один из восьми: «Подписывает за компанию». У мастера «Делает сметы» и «Принимает оплату» будут включены сразу, как он работает и сейчас.</p>
<h3 style="margin-top:28px">Один человек делает два дела</h3>
<p>Роль у него одна, главная. Второе дело добавляется переключателем: продавцу — «Ездит на выезды», мастеру — «Делает сметы». Владелец и администратор могут смотреть приложение глазами мастера, это уже работает.</p>
<h3 style="margin-top:28px">Вы спрашивали про «Пригласить»</h3>
<p>В настоящей компании кнопка делает ссылку. Письмо само не уходит: ссылку вы отправляете сами, в SMS или WhatsApp. Человек входит с той почтой, которую вы указали, и сразу попадает в компанию с выбранной ролью. Ссылка живёт 7 дней. В демо приглашение ненастоящее.</p>
<p>Проверить можно так: пригласите свою вторую почту с ролью «Мастер» и откройте ссылку в другом браузере.</p>
<p>Ошиблись с ролью у того, кто уже вошёл, — сейчас исправить нельзя. Сделаем смену роли.</p>
<h3 style="margin-top:28px">Команда</h3>
<p>Роль можно будет сменить у работающего человека, не отключая его. Список делится на три: работают, приглашены, отключены. Отключённый сразу уходит из первого списка, его работа остаётся в истории.</p></div></section>
<section class="band now"><div class="in"><h2>Три вопроса</h2>
<div class="q"><h3>1. Где менять права?</h3><p><b>А.</b> У человека: роль одинаковая у всех, отличия — в его карточке. Любую роль можно открыть и прочитать, что ей можно.<br><b>Б.</b> У самой роли: поменяли «Мастера» — поменялось у всех мастеров.</p><p><b>Совет: А.</b> Видно, что именно вы изменили и кому. Так сделано в Jobber и Housecall Pro.</p></div>
<div class="q"><h3>2. Может ли быть второй владелец?</h3><p><b>А.</b> Владелец один, партнёр — администратор. Может всё, кроме пяти вещей выше. Так сейчас.<br><b>Б.</b> Два равных владельца: каждый может отключить другого.</p><p><b>Совет: А.</b> Права почти те же, а отвечает за компанию один человек. Владение можно передать партнёру; сейчас эта кнопка спрятана в «Удалить аккаунт», вынесем в «Команду». В Jobber владелец тоже один.</p></div>
<div class="q"><h3>3. Давать субподрядчику телефон клиента?</h3><p><b>А.</b> Да, после того как он принял выезд, и только на время этой работы.<br><b>Б.</b> Нет, с клиентом говорит только ваш офис.</p><p><b>Совет: А.</b> Он на месте, ему надо позвонить: ворота, собака, опоздание. Если боитесь, что уведёт клиента, выбирайте Б.</p></div>
<p style="margin-top:20px">Ответить можно коротко: «1А, 2А, 3А». Пока не ответили, ничего в правах не меняем.</p></div></section>
</body></html>'''
open(D+'roles-page.html','w').write(html);print(len(html)//1024,'КБ')
