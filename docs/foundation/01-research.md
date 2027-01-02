# Основа приложения · 1. Как профессионалы строят приложение

Статус: черновик, шаг 1 из 2 · 02.01.2027 · задача #5689 · план — `02-plan.md`.

**Вывод.** Источники разных школ сходятся в одном порядке: **человек и его дело → вещи, с которыми он работает → связи и действия → меню и пути → устройство экрана → вид**. Вид последний, потому что держится на всём, что ниже. Отступы и места кнопок не решаются, пока не решено, что это за вещь, кому она нужна и куда ведёт.

**Как собрано.** 125 страниц получены полным текстом и прочитаны от первой до последней строки (картинки и видео не смотрели, у докладов Apple читали расшифровку). Из них выписано 581 правил с дословной цитатой; программа нашла каждую цитату в тексте страницы. Здесь — главные правила; все остальные с цитатами — `research-rules.csv`. Ещё 6 страниц (4 Jobber, 2 ServiceTitan) прочитаны инструментом чтения сайтов, цитаты из них программой не сверялись; они помечены в §8. Чего прочитать не удалось — §9.

Колонка «Для GoRix» — вывод автора, а не слова источника.

## 1. Порядок работы

| № | Правило | Простыми словами | Источник | Целиком | Для GoRix |
|---|---|---|---|---|---|
| П1 | **Слои идут снизу вверх** | Зачем → что входит → как устроено → что где стоит → как выглядит. Верхний слой держится на нижнем | [Гарретт, глава 2](http://www.jjg.net/elements/pdf/elements_ch02.pdf) | да | Порядок этапов плана. Спор о виде сначала проверяем на слой ниже |
| П2 | **Слои перекрываются, но верхний не заканчивают раньше нижнего** | Можно начать следующий слой, пока доделывается прежний. Нельзя объявить его готовым. Верх может заставить пересмотреть низ | [Гарретт, глава 2](http://www.jjg.net/elements/pdf/elements_ch02.pdf) · [Design Council, Framework for Innovation](https://www.designcouncil.org.uk/our-resources/framework-for-innovation/) | да | Возврат к прежнему этапу — норма, а не провал |
| П3 | **Сначала понять, потом решать** | Первая половина работы — убедиться, что чиним ту беду. «Понять, а не предположить» | [Design Council, «Double Diamond»](https://www.designcouncil.org.uk/our-resources/the-double-diamond/) · [GOV.UK, Discovery](https://www.gov.uk/service-manual/agile-delivery/how-the-discovery-phase-works) | да | До схемы — люди и их дела |
| П4 | **Просьба и нужда — не одно и то же** | Просят кнопку, а нужно быстрее получить деньги. Записывать и просьбу, и нужду | [GOV.UK, принципы](https://www.gov.uk/guidance/government-design-principles) · [GOV.UK, User needs](https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs) · [GOV.UK, Discovery](https://www.gov.uk/service-manual/agile-delivery/how-the-discovery-phase-works) | да | У каждой позиции плана сначала нужда, потом решение |
| П5 | **Догадка помечается догадкой** | Всё, что сказали не сами пользователи, — предположение, его надо проверить | [GOV.UK, User needs](https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs) | да | Мнения агентов и конкурентов — «предположение», пока не проверил подрядчик |
| П6 | **Дело человека — одной фразой с обстоятельствами** | «Когда я на крыше без связи, хочу…, чтобы…» | [NN/g, Personas vs JTBD](https://www.nngroup.com/articles/personas-jobs-be-done/) · [Christensen Institute, JTBD](https://www.christenseninstitute.org/theory/jobs-to-be-done/) · [Intercom, Job stories](https://www.intercom.com/blog/using-job-stories-design-features-ui-ux/) | да | Короткий список дел на роль |
| П7 | **Несколько разных вариантов до выбора** | Не оттенки одного, а разные устройства. Плохие отбросить на дешёвом наброске | [Apple WWDC14 №223](https://developer.apple.com/videos/play/wwdc2014/223/) · [Design Council, «Double Diamond»](https://www.designcouncil.org.uk/our-resources/the-double-diamond/) | да | По спорной позиции — 2–3 варианта устройства словами |
| П8 | **Набросок «место → действие → место»** | Перед макетом: где это живёт, как попасть, из чего состоит, куда ведёт. Словами, без цвета и отступов | [Shape Up гл. 4](https://basecamp.com/shapeup/1.3-chapter-04) | да | Формат всей схемы приложения |
| П9 | **Рисовать грубо нарочно** | Подробная картинка уводит спор к мелочам | [Shape Up гл. 4](https://basecamp.com/shapeup/1.3-chapter-04) · [Shape Up гл. 6](https://basecamp.com/shapeup/1.5-chapter-06) | да | До «да» на схему красивых экранов нет |
| П10 | **Пройти сценарий медленно, по шагу** | Так находят дыры: нет сети, нет телефона, клиент передумал | [Shape Up гл. 5](https://basecamp.com/shapeup/1.4-chapter-05) | да | Каждый главный путь проходим так, со сбоями |
| П11 | **Сначала проверить самое рискованное** | Не то, что легче, а то, где вероятнее ошибиться | [GOV.UK, Alpha](https://www.gov.uk/service-manual/agile-delivery/how-the-alpha-phase-works) | да | Пробная полоса на одном пути до обработки всех экранов |
| П12 | **Писать, чего не делаем** | Решить, сколько времени стоит идея, и резать объём, а не растягивать срок | [Basecamp, Shape Up гл. 2](https://basecamp.com/shapeup/1.1-chapter-02) · [Shape Up гл. 5](https://basecamp.com/shapeup/1.4-chapter-05) | да | У каждой позиции — срок и «не делаем» |
| П13 | **Показывать людям и учиться** | Макет дать в руки без объяснений, на телефоне, в настоящей обстановке | [Apple WWDC17 №818](https://developer.apple.com/videos/play/wwdc2017/818/) · [Apple WWDC14 №223](https://developer.apple.com/videos/play/wwdc2014/223/) | да | Проверка на 390, на улице, одной рукой |
| П14 | **Навигацию и вид не менять одним махом** | Linear, меняя вид, устройство меню намеренно не трогал | [Linear, UI redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) | да | Сначала каркас, потом вид; отдельные выпуски |

## 2. Структура: вещи, связи, действия

| № | Правило | Простыми словами | Источник | Целиком | Для GoRix |
|---|---|---|---|---|---|
| П15 | **Вещи раньше действий** | Сначала существительные (клиент, смета, счёт), потом глаголы. Иначе выходит набор разрозненных экранов | [Пратер, A List Apart 2015](https://alistapart.com/article/object-oriented-ux/) · [Пратер, A List Apart 2016](https://alistapart.com/article/ooux-a-foundation-for-interaction-design/) · [ooux.com](https://www.ooux.com/what-is-ooux) | да | Карта объектов — до экранов |
| П16 | **Вещь — то, что создают или меняют** | Календарь, карта, поиск, фильтр — это вид или инструмент, а не вещь | [Пратер, A List Apart 2015](https://alistapart.com/article/object-oriented-ux/) · [Adobe Design, Object maps](https://adobe.design/stories/leading-design/why-ux-designers-should-create-object-maps-and-how-to-start) | да | «Календарь» — вид выездов и задач. Своих полей у него нет |
| П17 | **Одна вещь — одно имя и определение** | Слово выбирают один раз и пишут, что оно значит | [Prototypr, ORCA по шагам](https://prototypr.io/post/an-introduction-to-object-oriented-ux-and-how-to-do-it) | да | Словарь названий RU / EN / ES |
| П18 | **Связи вещей и есть навигация** | Если смета принадлежит клиенту, из клиента видна смета, а из сметы клиент | [Пратер, A List Apart 2015](https://alistapart.com/article/object-oriented-ux/) | да | Переходы выводим из таблицы связей, не придумываем на экране |
| П19 | **Записать, что будет при удалении родителя** | Одни вещи без родителя не живут, другие живут | [Prototypr, ORCA по шагам](https://prototypr.io/post/an-introduction-to-object-oriented-ux-and-how-to-do-it) · [Adobe Design, Object maps](https://adobe.design/stories/leading-design/why-ux-designers-should-create-object-maps-and-how-to-start) | да | Удалили клиента — что со сметой, счётом, фото |
| П20 | **Таблица «вещь × действие»** | У действия: кто может, когда, зачем, насколько важно | [Пратер, A List Apart 2016](https://alistapart.com/article/ooux-a-foundation-for-interaction-design/) | да | Каждая кнопка приложения находится в таблице. Не нашлась — лишняя |
| П21 | **Сведения ранжируют принудительно** | Не «всё важное», а порядок 1, 2, 3 | [Пратер, A List Apart 2015](https://alistapart.com/article/object-oriented-ux/) · [Prototypr, ORCA по шагам](https://prototypr.io/post/an-introduction-to-object-oriented-ux-and-how-to-do-it) | да | Порядок строк на карточке — из ранга |
| П22 | **Строка ⊂ карточка ⊂ полный экран** | Что видно в списке, есть и в карточке, и на полном экране, тем же словом | [Prototypr, ORCA по шагам](https://prototypr.io/post/an-introduction-to-object-oriented-ux-and-how-to-do-it) | да | Проверка по таблице сведений |
| П23 | **Меньше вещей** | Что вырезать, что слить, что сделать просто состоянием | [Prototypr, ORCA по шагам](https://prototypr.io/post/an-introduction-to-object-oriented-ux-and-how-to-do-it) | да | У каждого объекта вопрос: вещь это или вид другой вещи |
| П24 | **Что рядом, решает сценарий** | Соседство кнопок берут из того, как человек работает, а не из устройства базы | [Гудвин (Cooper), интервью](https://articles.centercentre.com/goal_directed_design/) · [GOV.UK, Scoping](https://www.gov.uk/service-manual/design/scoping-your-service) | да | Таблица вещей проверяется сценарием |
| П25 | **Каждый элемент прослеживается до дела** | Нельзя назвать дело — элемент убирают | [Intercom, Job stories](https://www.intercom.com/blog/using-job-stories-design-features-ui-ux/) · [Гудвин (Cooper), интервью](https://articles.centercentre.com/goal_directed_design/) | да | Колонка «зачем» у каждой кнопки и строки |

## 3. Меню, разделы, переходы

| № | Правило | Простыми словами | Источник | Целиком | Для GoRix |
|---|---|---|---|---|---|
| П26 | **Сначала структура, потом меню** | Меню — лишь видимая часть структуры. Нельзя выбирать его по внешнему виду | [NN/g, IA vs Navigation](https://www.nngroup.com/articles/ia-vs-navigation/) · [NN/g, IA Study Guide](https://www.nngroup.com/articles/ia-study-guide/) | да | Состав вкладок решаем после карты объектов |
| П27 | **Опись всего, что есть, с пометкой** | Каждому экрану и кнопке: оставить, исправить, убрать. Опись ведут дальше | [NN/g, Content Inventory](https://www.nngroup.com/articles/content-audits/) | да | Сверка — на готовых описях карточек и нажатий |
| П28 | **Меню проверяют на людях без картинок** | Голое дерево слов и задание «где вы это найдёте?» | [NN/g, Tree Testing](https://www.nngroup.com/articles/tree-testing/) | да | Дешёвая проверка до кода |
| П29 | **Группы придумывают карточками** | 30–50 карточек, от 15 человек. Меньше — не вывод | [NN/g, Card Sorting](https://www.nngroup.com/articles/card-sorting-definition/) | да | 15 подрядчиков у нас нет: сортировку не делаем, см. §7 |
| П30 | **Широко лучше, чем глубоко** | При прочих равных глубокое меню труднее. Длинный список делить заголовками | [NN/g, Flat vs Deep](https://www.nngroup.com/articles/flat-vs-deep-hierarchy/) | да | Частое — не дальше 1–2 уровней от вкладки |
| П31 | **Вкладка — место, а не действие** | От трёх до пяти, подпись в одно слово, порядок не меняется | [Apple HIG, Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [Apple WWDC25 №359](https://developer.apple.com/videos/play/wwdc2025/359/) · [Material 3, Navigation bar](https://m3.material.io/components/navigation-bar/guidelines) | да | «＋» — не вкладка |
| П32 | **Вкладки видны при ходьбе вглубь** | Иначе человек забывает, где он. Исключение — окно поверх экрана | [Apple HIG, Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [Apple WWDC22 №10001](https://developer.apple.com/videos/play/wwdc2022/10001/) | да | Расходится с принятым для карточек — `02-plan.md` §6 |
| П33 | **Вкладку «Ещё» не раздувать** | То, что в ней, хуже замечают и дольше достают | [Apple HIG, Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) | да | В «Ещё» только редкое |
| П34 | **Не перебрасывать на другую вкладку** | Открыл смету из клиента — остался в «Клиентах» | [Apple WWDC22 №10001](https://developer.apple.com/videos/play/wwdc2022/10001/) | да | Правило для каждой стрелки схемы |
| П35 | **«Назад» — на один шаг, откуда пришёл** | Место в списке, поиск и фильтр сохраняются. Стрелка и жест ведут в одно место | [NN/g, Overloaded Commands](https://www.nngroup.com/articles/overloaded-vs-generic-commands/) · [Android, Navigation principles](https://developer.android.com/guide/navigation/principles) · [Material 3, Navigation bar](https://m3.material.io/components/navigation-bar/guidelines) | да | У каждого экрана записано, куда ведёт «назад» |
| П36 | **Пришёл по ссылке — «назад» всё равно есть** | Ведёт к родителю, как будто дошёл сам | [Android, Navigation principles](https://developer.android.com/guide/navigation/principles) · [Shopify, Navigation](https://shopify.dev/docs/apps/design/navigation) | да | Push, письмо, адрес сайта |
| П37 | **Поиск по всему — в одном месте** | Сразу по мере ввода, итоги по видам записей | [Apple HIG, Searching](https://developer.apple.com/design/human-interface-guidelines/searching) · [Apple HIG, Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) | да | Один общий поиск, в каждом списке — фильтр этого списка |
| П38 | **Главная не повторяет разделы** | Сведения показывать можно. Дублировать функции разделов — путаница | [Apple WWDC22 №10001](https://developer.apple.com/videos/play/wwdc2022/10001/) · [Stripe, Design](https://docs.stripe.com/stripe-apps/design) | да | Главная — что требует внимания сейчас |
| П39 | **Широкий экран: список и запись рядом** | На телефоне по очереди. Возможности одни и те же | [Material 3, List-detail](https://m3.material.io/foundations/layout/canonical-examples/list-detail) · [Android, Canonical layouts](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts) · [Apple HIG, Layout](https://developer.apple.com/design/human-interface-guidelines/layout) | да | 1280 — две колонки, 820 — по умолчанию одна |

## 4. Экран: шапка, действия, окна

| № | Правило | Простыми словами | Источник | Целиком | Для GoRix |
|---|---|---|---|---|---|
| П40 | **Экран отвечает на три вопроса** | Где я? Что могу сделать? Куда дальше? | [Apple WWDC25 №359](https://developer.apple.com/videos/play/wwdc2025/359/) | да | Проверка каждого экрана |
| П41 | **Одно главное действие** | Выделено только оно. Опасное главным не бывает | [Apple HIG, Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) · [Shopify, Navigation](https://shopify.dev/docs/apps/design/navigation) · [Apple HIG, Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) · [Android, Layout & nav patterns](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns) | да | Из таблицы «вещь × действие», по статусу |
| П42 | **На телефоне главное — в середине или внизу** | Туда легче дотянуться | [Apple HIG, Designing for ios](https://developer.apple.com/design/human-interface-guidelines/designing-for-ios) · [Smashing, One-hand usage](https://www.smashingmagazine.com/2020/02/design-mobile-apps-one-hand-usage/) | да | Наша нижняя панель карточки с этим совпадает |
| П43 | **Частое не прятать в «⋯»** | Там редкое. Один-два пункта — меню не нужно | [NN/g, Contextual Menus](https://www.nngroup.com/articles/contextual-menus-guidelines/) · [Apple HIG, Pull down buttons](https://developer.apple.com/design/human-interface-guidelines/pull-down-buttons) · [NN/g, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/) | да | Место действия — по частоте, частоту надо записать |
| П44 | **Каждую вещь — один раз** | Не заметили — переставить или выделить, а не поставить вторую копию | [NN/g, Reduce Redundancy](https://www.nngroup.com/articles/reduce-redundancydecrease-duplicated-design-decisions/) · [NN/g, Duplicate Links](https://www.nngroup.com/articles/duplicate-links/) · [Shopify, App structure](https://shopify.dev/docs/apps/design/app-structure) | да | Главное правило против повторов |
| П45 | **Повтор — только с доказательством** | Мало, далеко друг от друга, не в одном окне | [NN/g, Duplicate Links](https://www.nngroup.com/articles/duplicate-links/) | да | Исключения списком, с причиной |
| П46 | **Кнопка рядом с тем, что меняет** | «Добавить» — в заголовке своего раздела | [Apple WWDC17 №802](https://developer.apple.com/videos/play/wwdc2017/802/) · [Shopify, шаблон Details](https://shopify.dev/docs/api/app-home/latest/patterns/templates/details) · [NN/g, Contextual Menus](https://www.nngroup.com/articles/contextual-menus-guidelines/) | да | «＋ Адрес» у адресов, а не в общем меню |
| П47 | **Самое важное — сверху и в начале строки** | Взгляд идёт оттуда | [Apple HIG, Layout](https://developer.apple.com/design/human-interface-guidelines/layout) | да | Чьё, сколько, в каком статусе — первым экраном |
| П48 | **Сначала нужное, остальное по нажатию** | Не глубже двух уровней раскрытия | [NN/g, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/) · [Apple WWDC25 №359](https://developer.apple.com/videos/play/wwdc2025/359/) | да | Экран → одна шторка, дальше нельзя |
| П49 | **Шторка — для короткого дела** | Долгое — на целый экран. Две шторки сразу нельзя | [Apple HIG, Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [Apple HIG, Modality](https://developer.apple.com/design/human-interface-guidelines/modality) | да | Список «что шторка, что экран» |
| П50 | **Из окна всегда есть видимый выход** | Введённое не теряется: изменил — спросить, не менял — закрыть молча | [Apple HIG, Modality](https://developer.apple.com/design/human-interface-guidelines/modality) · [Apple HIG, Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [Apple WWDC22 №10001](https://developer.apple.com/videos/play/wwdc2022/10001/) · [Android, Predictive back](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture) | да | Одно правило на все формы |
| П51 | **Жест — только ускоритель** | То же самое есть видимой кнопкой | [Apple WWDC21 №10126](https://developer.apple.com/videos/play/wwdc2021/10126/) · [Apple HIG, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) · [W3C, WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/) | да | Смахивание и долгое нажатие — дубль кнопки, это разрешённый повтор |
| П52 | **Повторяющийся экран — по одному шаблону** | Форма и место действий заранее известны | [Stripe, Patterns](https://docs.stripe.com/stripe-apps/patterns) · [NN/g, Consistency](https://www.nngroup.com/articles/consistency-and-standards/) · [Material 3, Canonical layouts](https://m3.material.io/foundations/layout/canonical-examples/overview) | да | Виды экранов — закрытым списком, свои не придумываем |

## 5. Слова

| № | Правило | Простыми словами | Источник | Целиком | Для GoRix |
|---|---|---|---|---|---|
| П53 | **Одно дело — одно слово и один значок** | И наоборот: одинаковое слово не делает разного | [W3C, Consistent Identification](https://www.w3.org/WAI/WCAG22/Understanding/consistent-identification.html) · [NN/g, Overloaded Commands](https://www.nngroup.com/articles/overloaded-vs-generic-commands/) · [NN/g, Consistency](https://www.nngroup.com/articles/consistency-and-standards/) | да | Словарь действий |
| П54 | **Кнопка — глагол, раздел — существительное** | 2–4 слова, что произойдёт. Не «ОК», не «Да» | [NN/g, UI Copy](https://www.nngroup.com/articles/ui-copy/) · [Shopify, Navigation](https://shopify.dev/docs/apps/design/navigation) · [Apple HIG, Writing](https://developer.apple.com/design/human-interface-guidelines/writing) | да | «Отправить счёт», «Счета» |
| П55 | **Обычные слова, не свои** | Не выдумывать терминов | [Linear Method](https://linear.app/method/introduction) · [NN/g, UI Copy](https://www.nngroup.com/articles/ui-copy/) · [GOV.UK, User needs](https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs) | да | Сверка со словами подрядчиков США |
| П56 | **Значок без подписи понятен не всегда** | Сомнение — подписать | [Apple WWDC21 №10126](https://developer.apple.com/videos/play/wwdc2021/10126/) · [Laws of UX, Хик](https://lawsofux.com/hicks-law/) | да | Список значков, которым можно без слова |

## 6. Состояния, ошибки, улица

| № | Правило | Простыми словами | Источник | Целиком | Для GoRix |
|---|---|---|---|---|---|
| П57 | **Пусто — объяснить и дать кнопку** | Что здесь будет и как наполнить. Пока грузится, «пусто» не писать | [NN/g, Empty States](https://www.nngroup.com/articles/empty-state-interface-design/) · [Apple HIG, Writing](https://developer.apple.com/design/human-interface-guidelines/writing) · [Stripe, Patterns](https://docs.stripe.com/stripe-apps/patterns) | да | У каждого списка и вкладки |
| П58 | **Нет сети — не ошибка** | Работать дальше, сказать просто: «Сохранено на телефоне, уйдёт позже» | [A List Apart, Offline First](https://alistapart.com/article/offline-first/) · [web.dev, Offline UX](https://web.dev/articles/offline-ux-design-guidelines) · [Android, Offline-first](https://developer.android.com/topic/architecture/data-layer/offline-first) | да | Состояние описано у каждого действия |
| П59 | **Без сети отключать точечно** | Только то, что правда требует сети, с объяснением | [web.dev, Offline UX](https://web.dev/articles/offline-ux-design-guidelines) · [Android, Offline-first](https://developer.android.com/topic/architecture/data-layer/offline-first) | да | Отправка клиенту, оплата картой |
| П60 | **Деньги: молча «последний победил» опасно** | Источник называет этот способ обычным и допускает проверку версий. Для денег вывод наш: проверять на сервере | [Android, Offline-first](https://developer.android.com/topic/architecture/data-layer/offline-first) | да | Сбой «двое правили одно» — в каждом денежном пути |
| П61 | **Ошибка — рядом, словами, с выходом** | Что не так, что сделать, введённое цело | [NN/g, Error Messages](https://www.nngroup.com/articles/error-message-guidelines/) · [Apple HIG, Writing](https://developer.apple.com/design/human-interface-guidelines/writing) · [W3C, Redundant Entry](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) | да | Совпадает с правилом 33 |
| П62 | **Дать отмену, спрашивать редко** | Вопрос «Точно?» на каждом шагу перестают читать. Спрашивать при необратимом | [NN/g, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog/) · [Apple HIG, Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) | да | Какие действия с вопросом, какие с «Вернуть» |
| П63 | **Деньги, договор, удаление — защита** | Хотя бы одно: отменить, проверить, подтвердить | [W3C, Error Prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html) | да | Оплата, подпись, отправка счёта |
| П64 | **То, что исчезает само, не единственный путь** | Не все успевают за таймером | [Apple HIG, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) | да | После «Вернуть» на 5 секунд должна оставаться Корзина |
| П65 | **Не спрашивать дважды** | Адрес, имя, суммы переходят сами | [W3C, WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/) · [W3C, Redundant Entry](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) · [GOV.UK, Discovery](https://www.gov.uk/service-manual/agile-delivery/how-the-discovery-phase-works) | да | Что переносится: лид → смета → работа → счёт |
| П66 | **Нажимать легко** | Зона 44 у Apple; 24 — лишь нижняя граница W3C. Зоны соседей не накладываются | [Apple HIG, Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) · [W3C, Target Size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) · [Laws of UX, Фиттс](https://lawsofux.com/fittss-law/) | да | Совпадает с правилом 3 |
| П67 | **Телефон держат по-разному** | И меняют хват. Угол экрана опасную кнопку не защищает | [Хубер, UXmatters 2013](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php) | да | Не строить всё под правый большой палец |
| П68 | **Не только цветом** | Ещё значок и слово | [Apple HIG, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) · [web.dev, Offline UX](https://web.dev/articles/offline-ux-design-guidelines) | да | Совпадает с правилом 2 |
| П69 | **Отклик: 0,1 · 1 · 10 секунд** | До 0,1 с — как будто сразу. До 1 с — мысль не рвётся. Дольше 10 с — человек уходит, нужен ход и «отменить» | [NN/g, Response Times](https://www.nngroup.com/articles/response-times-3-important-limits/) | да | Пределы скорости в мерке плана |

## 7. Где источники спорят и кого слушаем

| Спор | Кто за что | Слушаем | Почему |
|---|---|---|---|
| Вещи или сценарии первыми | OOUX: вещи. [Гудвин (Cooper), интервью](https://articles.centercentre.com/goal_directed_design/): сценарии решают, что рядом | **Люди и дела → вещи → проверка сценарием** | OOUX сам ставит первым вопрос «кто человек» ([Пратер, A List Apart 2016](https://alistapart.com/article/ooux-a-foundation-for-interaction-design/)) и называет себя добавкой, а не заменой ([LogRocket, OOUX](https://blog.logrocket.com/ux-design/object-oriented-ux-ooux/)) |
| Персоны или «дела» | [Intercom, Job stories](https://www.intercom.com/blog/using-job-stories-design-features-ui-ux/) против персон. [NN/g, Personas vs JTBD](https://www.nngroup.com/articles/personas-jobs-be-done/): нужны оба | Роль + дело | У мастера и офиса разные дела в одной карточке |
| Закрытый кружок или открыто с людьми | [Basecamp, Shape Up гл. 2](https://basecamp.com/shapeup/1.1-chapter-02): узкий круг. GOV.UK: постоянно с людьми | Черновик — узко, перед выбором — живым людям | Схему на 20+ объектов толпой не собрать, но без людей она догадка |
| Переделывать всё сразу или частями | [Linear, Design reset](https://linear.app/now/a-design-reset): сразу. [Linear Method](https://linear.app/method/introduction): небольшими частями | **Решить целиком, вводить частями**: общий каркас разом, экраны группами | Разнобой рождается, когда решают по одному экрану |
| Держаться привычного или улучшать | [Laws of UX, Якоб](https://lawsofux.com/jakobs-law/), [NN/g, Personas vs JTBD](https://www.nngroup.com/articles/personas-jobs-be-done/): привычное. Дела-JTBD: искать с чистого листа | Схему думаем с чистого листа, менять — с названной пользой | Слова основателя: «не делать из того, что у нас есть, а проверить» |
| «⋯» в шапке | [Material 3, App bars](https://m3.material.io/components/app-bars/guidelines): по возможности без него. [Apple HIG, Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars), [Android, Layout & nav patterns](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns): редкое туда | Apple, плюс «в „⋯“ только редкое» | Телефон первый — iPhone; обе школы согласны, что частое там не прячут |
| Плавающая «＋» внизу или «＋» в шапке | [Material 3, FAB](https://m3.material.io/components/floating-action-button/guidelines): внизу справа. У Apple на прочитанных страницах такой кнопки нет, действия — в панелях | Решает позиция «Шапка и действия» | В дизайн-системе плавающей «＋» уже нет: она закрывала содержимое |
| «Назад» — откуда пришёл или к родителю | [Apple WWDC22 №10001](https://developer.apple.com/videos/play/wwdc2022/10001/): откуда пришёл. [Shopify, Navigation](https://shopify.dev/docs/apps/design/navigation): к родителю | Внутри приложения — откуда пришёл; по внешней ссылке — к родителю | Так же у [Android, Navigation principles](https://developer.android.com/guide/navigation/principles) |
| Удаление: вопрос или «Вернуть» | [Apple HIG, Pull down buttons](https://developer.apple.com/design/human-interface-guidelines/pull-down-buttons): спросить. [Apple HIG, Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [NN/g, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog/): обратимое — без вопроса | Обратимое — «Вернуть», необратимое — вопрос | Сами источники различают обратимое и нет |
| Повторы | [NN/g, Reduce Redundancy](https://www.nngroup.com/articles/reduce-redundancydecrease-duplicated-design-decisions/): один раз. Там же: немного перекрёстных ссылок полезно | Действие — одно место. Ссылки на связанное — в обе стороны | Ссылка ведёт к вещи, а не повторяет действие |
| Недоступный пункт | [Apple HIG, Menus](https://developer.apple.com/design/human-interface-guidelines/menus): серым. [Apple HIG, Context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus): скрыть | Роль не может никогда — нет; сейчас нельзя — есть и объясняет | Уже принято (DS §12.2а), ближе к [Apple HIG, Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) |
| «Зоны большого пальца» | [Smashing, One-hand usage](https://www.smashingmagazine.com/2020/02/design-mobile-apps-one-hand-usage/) опирается на схему Хубера. Он сам позже просил ей не пользоваться (комментарий под [Хубер, UXmatters 2013](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php)) | Низ и середина — удобно, но без карт «зон» | Автор исправил себя |
| Сколько людей нужно для проверки | [NN/g, 5 Users](https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/): 5, раундами; для двух групп 3–4 из каждой. [NN/g, Card Sorting](https://www.nngroup.com/articles/card-sorting-definition/): от 15 | Проверка экранов и меню — раунды по 3–5 | Это поиск ошибок, а не проценты; сортировку карточек не делаем |
| Подсказки «?» | [Apple WWDC21 №10126](https://developer.apple.com/videos/play/wwdc2021/10126/): экран понятен сам, без обучения. [W3C, WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/): помощь всегда в одном месте | «?» остаётся, но экран понятен и без неё | Основатель: «?» везде. Спора по месту нет |

**Кого слушаем вообще.** Закон и доступность (W3C) → слова основателя о продукте → Apple HIG (телефон первый, iPhone) → исследования NN/g → Material/Android → примеры компаний. Расхождение со словом основателя не решаем сами: список в `02-plan.md` §6.

## 8. Карточка записи: сравнение, а не основа

| Кто | Шапка | Разделы | Главное действие | Редкое | Без сети |
|---|---|---|---|---|---|
| [Jobber](https://help.getjobber.com/en/articles/jobs-in-the-jobber-app/) * | назад, звонок, SMS, статус, адрес, маршрут | выезд: Visit · Details · Notes; [клиент](https://help.getjobber.com/en/articles/client-information-in-the-jobber-app/) *: Client · Work · Notes | у работы кнопка меняется от статуса | «⋯» More Actions | на прочитанных страницах нет |
| ServiceTitan | [ServiceTitan, Job в телефоне](https://help.servicetitan.com/docs/explore-job-details-and-actions-in-fma): номер, статус, время, связь; сжимается при прокрутке | Job · Location · Equipment · Forms · Estimates · Invoice; на планшете — меню сбоку | внизу: Dispatch → Arrive → Close Out | добавить — под Add; в офисе Job Actions | обновление только с сетью |
| Housecall Pro | [Housecall Pro, Customer Profile](https://help.housecallpro.com/en/articles/9764383-customer-profile-overview): сверху три ближайших выезда | вкладки по видам записей, общая лента | по работе данных нет (статья — анонс видео) | — | [Housecall Pro, Mobile FAQ](https://help.housecallpro.com/en/articles/4747652-housecall-pro-mobile-faq): смотреть открытое раньше, править нельзя |
| HubSpot | [HubSpot, Records](https://knowledge.hubspot.com/records/work-with-records): имя и ряд быстрых действий | три колонки; [HubSpot, Records на телефоне](https://knowledge.hubspot.com/mobile/work-with-records-in-the-hubspot-mobile-app): вкладки | значки вверху | Actions; на телефоне «⋯» | править нельзя |
| Salesforce | [Salesforce Trailhead](https://trailhead.salesforce.com/content/learn/modules/lex_customization/lex_customization_page_layouts): ключевые поля и кнопки | Details и Related отдельно | вверху | — | не сказано |
| Shopify | [Shopify, шаблон Details](https://shopify.dev/docs/api/app-home/latest/patterns/templates/details): «назад» и название | главное слева, справочное сбоку; действие раздела — в его заголовке | сохранить — в панели правок | удалить — второстепенная, с вопросом | не сказано |

\* прочитано инструментом чтения сайтов, программой не сверено; туда же — [Jobber: основы](https://help.getjobber.com/en/articles/jobber-app-basics), [Jobber: навигация на сайте](https://help.getjobber.com/en/articles/navigating-jobber/), [ServiceTitan: Job record](https://help.servicetitan.com/docs/job-record-overview), [устройство приложения](https://help.servicetitan.com/v1/docs/explore-the-main-layout-of-fma).

**Общее у большинства:** сверху — кто, статус, связь; действие по статусу видно сразу; редкое спрятано; связанные записи собраны вместе. **Клиент и адрес — разные вещи** ([ServiceTitan, Customer и Location](https://help.servicetitan.com/docs/customer-and-location-records-overview): у клиента много адресов, работу заводят от адреса). **Где мы можем быть сильнее:** работа без сети — у Housecall Pro и HubSpot править нельзя.

## 9. Не прочитано и оговорки

| Что | Почему | Чем заменено |
|---|---|---|
| Airbnb, «Building a visual language» и «The way we build» | сайт отказал | ничем; выводов из Airbnb в документе нет |
| Книга Купера «About Face» | платная, страница издателя отказала | интервью Купера и Гудвин, статья Википедии |
| Книга Гарретта целиком | платная | глава 2 и схема с его сайта |
| Официальное описание шагов ORCA | это курс и подкаст; страница с сайта убрана | две статьи Пратер и два пересказа (Prototypr, LogRocket) |
| Ulwick о JTBD (jobs-to-be-done.com) | отказ | Christensen Institute, Intercom, NN/g |
| Статья Salesforce для администраторов | отказ | урок Trailhead |
| Housecall Pro: страница работы | в статье только видео | — |
| Apple Contacts | прочитан раздел руководства: кнопки связи под именем, удаление внутри «Изменить» | [страница](https://support.apple.com/guide/iphone/add-and-use-contact-information-iph3e0ca2db/ios) |
| Внутренняя кухня Stripe и Shopify | искали, первоисточника о процессе не нашли; прочитаны их открытые правила для приложений | — |

- Тесты NN/g с числами людей — статьи разных лет; число «5» — 2000 года.
- Исследование Хубера — 2013 год, телефоны были меньше.
- Вся сборка — чтение, а не разговоры с подрядчиками. Это главный пробел, и план начинает с него.

## 10. Источники, прочитанные целиком

| Группа | Страница | Правил выписано |
|---|---|---|
| A1 | [Design Council, «Double Diamond»](https://www.designcouncil.org.uk/our-resources/the-double-diamond/) | 3 |
| A1 | [Design Council, Framework for Innovation](https://www.designcouncil.org.uk/our-resources/framework-for-innovation/) | 4 |
| A1 | [GOV.UK, Alpha](https://www.gov.uk/service-manual/agile-delivery/how-the-alpha-phase-works) | 5 |
| A1 | [GOV.UK, Discovery](https://www.gov.uk/service-manual/agile-delivery/how-the-discovery-phase-works) | 6 |
| A1 | [GOV.UK, User needs](https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs) | 5 |
| A1 | [GOV.UK, принципы](https://www.gov.uk/guidance/government-design-principles) | 6 |
| A1 | [GOV.UK, Scoping](https://www.gov.uk/service-manual/design/scoping-your-service) | 6 |
| A1 | [Гарретт, глава 2](http://www.jjg.net/elements/pdf/elements_ch02.pdf) | 6 |
| A1 | [Гарретт, схема 2000 г.](http://www.jjg.net/elements/pdf/elements.pdf) | 3 |
| A1 | [Christensen Institute, JTBD](https://www.christenseninstitute.org/theory/jobs-to-be-done/) | 5 |
| A1 | [Intercom, Job stories](https://www.intercom.com/blog/using-job-stories-design-features-ui-ux/) | 5 |
| A1 | [NN/g, Personas vs JTBD](https://www.nngroup.com/articles/personas-jobs-be-done/) | 5 |
| A1 | [Shape Up гл. 4](https://basecamp.com/shapeup/1.3-chapter-04) | 5 |
| A1 | [Shape Up гл. 6](https://basecamp.com/shapeup/1.5-chapter-06) | 5 |
| A1 | [Basecamp, Shape Up гл. 2](https://basecamp.com/shapeup/1.1-chapter-02) | 5 |
| A1 | [Shape Up гл. 5](https://basecamp.com/shapeup/1.4-chapter-05) | 5 |
| A2 | [Linear Method](https://linear.app/method/introduction) | 5 |
| A2 | [Linear, UI redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) | 5 |
| A2 | [Linear, Design reset](https://linear.app/now/a-design-reset) | 3 |
| A2 | [Shopify, Design](https://shopify.dev/docs/apps/design) | 2 |
| A2 | [Shopify, App structure](https://shopify.dev/docs/apps/design/app-structure) | 5 |
| A2 | [Shopify, Navigation](https://shopify.dev/docs/apps/design/navigation) | 6 |
| A2 | [Stripe, Design](https://docs.stripe.com/stripe-apps/design) | 4 |
| A2 | [Stripe, Patterns](https://docs.stripe.com/stripe-apps/patterns) | 5 |
| A2 | [Apple WWDC17 №818](https://developer.apple.com/videos/play/wwdc2017/818/) | 3 |
| A2 | [Apple WWDC21 №10126](https://developer.apple.com/videos/play/wwdc2021/10126/) | 6 |
| A2 | [Apple WWDC17 №802](https://developer.apple.com/videos/play/wwdc2017/802/) | 6 |
| A2 | [Apple WWDC25 №359](https://developer.apple.com/videos/play/wwdc2025/359/) | 6 |
| A2 | [Apple WWDC22 №10001](https://developer.apple.com/videos/play/wwdc2022/10001/) | 6 |
| A2 | [Apple WWDC14 №223](https://developer.apple.com/videos/play/wwdc2014/223/) | 4 |
| B1 | [Купер, интервью об About Face 4](https://www.infoq.com/news/2014/10/cooper-about-face-4) | 4 |
| B1 | [Гудвин (Cooper), интервью](https://articles.centercentre.com/goal_directed_design/) | 5 |
| B1 | [Википедия, Alan Cooper](https://en.wikipedia.org/wiki/Alan_Cooper_(software_designer)) | 2 |
| B1 | [Adobe Design, Object maps](https://adobe.design/stories/leading-design/why-ux-designers-should-create-object-maps-and-how-to-start) | 4 |
| B1 | [Пратер, A List Apart 2015](https://alistapart.com/article/object-oriented-ux/) | 6 |
| B1 | [Пратер, A List Apart 2016](https://alistapart.com/article/ooux-a-foundation-for-interaction-design/) | 6 |
| B1 | [ooux.com, Resources](https://ooux.com/resources) | 1 |
| B1 | [Prototypr, ORCA по шагам](https://prototypr.io/post/an-introduction-to-object-oriented-ux-and-how-to-do-it) | 6 |
| B1 | [LogRocket, OOUX](https://blog.logrocket.com/ux-design/object-oriented-ux-ooux/) | 5 |
| B1 | [ooux.com](https://www.ooux.com/what-is-ooux) | 2 |
| B2 | [NN/g, 5 Users](https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/) | 4 |
| B2 | [NN/g, Service Blueprints](https://www.nngroup.com/articles/service-blueprints-definition/) | 4 |
| B2 | [NN/g, Card Sorting](https://www.nngroup.com/articles/card-sorting-definition/) | 6 |
| B2 | [NN/g, Reduce Redundancy](https://www.nngroup.com/articles/reduce-redundancydecrease-duplicated-design-decisions/) | 4 |
| B2 | [NN/g, Duplicate Links](https://www.nngroup.com/articles/duplicate-links/) | 5 |
| B2 | [NN/g, Flat vs Deep](https://www.nngroup.com/articles/flat-vs-deep-hierarchy/) | 5 |
| B2 | [NN/g, IA Study Guide](https://www.nngroup.com/articles/ia-study-guide/) | 2 |
| B2 | [NN/g, IA vs Navigation](https://www.nngroup.com/articles/ia-vs-navigation/) | 4 |
| B2 | [NN/g, Content Inventory](https://www.nngroup.com/articles/content-audits/) | 5 |
| B2 | [NN/g, Journeys vs Flows](https://www.nngroup.com/articles/user-journeys-vs-user-flows/) | 5 |
| B2 | [NN/g, Overloaded Commands](https://www.nngroup.com/articles/overloaded-vs-generic-commands/) | 5 |
| B2 | [NN/g, Task Analysis](https://www.nngroup.com/articles/task-analysis/) | 5 |
| B2 | [NN/g, Tree Testing](https://www.nngroup.com/articles/tree-testing/) | 6 |
| B2 | [NN/g, Wireflows](https://www.nngroup.com/articles/wireflows/) | 5 |
| C1 | [Apple HIG, Action sheets](https://developer.apple.com/design/human-interface-guidelines/action-sheets) | 5 |
| C1 | [Apple HIG, Context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus) | 5 |
| C1 | [Apple HIG, Designing for ios](https://developer.apple.com/design/human-interface-guidelines/designing-for-ios) | 4 |
| C1 | [Apple HIG, Designing for ipados](https://developer.apple.com/design/human-interface-guidelines/designing-for-ipados) | 3 |
| C1 | [Apple HIG, Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) | 3 |
| C1 | [Apple HIG, Menus](https://developer.apple.com/design/human-interface-guidelines/menus) | 6 |
| C1 | [Apple HIG, Modality](https://developer.apple.com/design/human-interface-guidelines/modality) | 6 |
| C1 | [Apple HIG, Pull down buttons](https://developer.apple.com/design/human-interface-guidelines/pull-down-buttons) | 4 |
| C1 | [Apple HIG, Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) | 5 |
| C1 | [Apple HIG, Searching](https://developer.apple.com/design/human-interface-guidelines/searching) | 4 |
| C1 | [Apple HIG, Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls) | 4 |
| C1 | [Apple HIG, Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) | 5 |
| C1 | [Apple HIG, Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars) | 3 |
| C1 | [Apple HIG, Split views](https://developer.apple.com/design/human-interface-guidelines/split-views) | 3 |
| C1 | [Apple HIG, Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) | 6 |
| C1 | [Apple HIG, Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) | 6 |
| C3 | [Android, Predictive back](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture) | 4 |
| C3 | [Android, Canonical layouts](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts) | 4 |
| C3 | [Android, Navigation principles](https://developer.android.com/guide/navigation/principles) | 4 |
| C3 | [Android, Offline-first](https://developer.android.com/topic/architecture/data-layer/offline-first) | 6 |
| C3 | [Android, Layout & nav patterns](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns) | 5 |
| C3 | [Apple HIG, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) | 6 |
| C3 | [Apple HIG, Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) | 6 |
| C3 | [Apple HIG, Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) | 5 |
| C3 | [Apple HIG, Entering data](https://developer.apple.com/design/human-interface-guidelines/entering-data) | 5 |
| C3 | [Apple HIG, Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) | 5 |
| C3 | [Apple HIG, Layout](https://developer.apple.com/design/human-interface-guidelines/layout) | 5 |
| C3 | [Apple HIG, Loading](https://developer.apple.com/design/human-interface-guidelines/loading) | 3 |
| C3 | [Apple HIG, Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications) | 5 |
| C3 | [Apple HIG, Settings](https://developer.apple.com/design/human-interface-guidelines/settings) | 4 |
| C3 | [Apple HIG, Undo and redo](https://developer.apple.com/design/human-interface-guidelines/undo-and-redo) | 4 |
| C3 | [Apple HIG, Writing](https://developer.apple.com/design/human-interface-guidelines/writing) | 6 |
| C3 | [Material 3, App bars](https://m3.material.io/components/app-bars/guidelines) | 6 |
| C3 | [Material 3, Canonical layouts](https://m3.material.io/foundations/layout/canonical-examples/overview) | 3 |
| C3 | [Material 3, List-detail](https://m3.material.io/foundations/layout/canonical-examples/list-detail) | 5 |
| C3 | [Material 3, FAB](https://m3.material.io/components/floating-action-button/guidelines) | 5 |
| C3 | [Material 3, Navigation bar](https://m3.material.io/components/navigation-bar/guidelines) | 6 |
| C3 | [Material 3, Bottom sheets](https://m3.material.io/components/bottom-sheets/guidelines) | 5 |
| D | [A List Apart, Offline First](https://alistapart.com/article/offline-first/) | 6 |
| D | [Хубер, UXmatters 2013](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php) | 5 |
| D | [Laws of UX, Фиттс](https://lawsofux.com/fittss-law/) | 2 |
| D | [Laws of UX, Хик](https://lawsofux.com/hicks-law/) | 4 |
| D | [Laws of UX, Якоб](https://lawsofux.com/jakobs-law/) | 2 |
| D | [Laws of UX, Миллер](https://lawsofux.com/millers-law/) | 2 |
| D | [NN/g, 10 эвристик](https://www.nngroup.com/articles/ten-usability-heuristics/) | 5 |
| D | [NN/g, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog/) | 6 |
| D | [NN/g, Consistency](https://www.nngroup.com/articles/consistency-and-standards/) | 5 |
| D | [NN/g, UI Copy](https://www.nngroup.com/articles/ui-copy/) | 6 |
| D | [NN/g, Empty States](https://www.nngroup.com/articles/empty-state-interface-design/) | 4 |
| D | [NN/g, Error Messages](https://www.nngroup.com/articles/error-message-guidelines/) | 6 |
| D | [NN/g, Contextual Menus](https://www.nngroup.com/articles/contextual-menus-guidelines/) | 5 |
| D | [NN/g, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/) | 5 |
| D | [NN/g, Slips](https://www.nngroup.com/articles/slips/) | 5 |
| D | [Smashing, One-hand usage](https://www.smashingmagazine.com/2020/02/design-mobile-apps-one-hand-usage/) | 6 |
| D | [W3C, Consistent Identification](https://www.w3.org/WAI/WCAG22/Understanding/consistent-identification.html) | 4 |
| D | [W3C, Error Prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html) | 4 |
| D | [W3C, Redundant Entry](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) | 4 |
| D | [W3C, Target Size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) | 5 |
| D | [W3C, WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/) | 6 |
| D | [web.dev, Offline UX](https://web.dev/articles/offline-ux-design-guidelines) | 6 |
| E | [NN/g, Response Times](https://www.nngroup.com/articles/response-times-3-important-limits/) | 1 |
| G | [Housecall Pro, Customer Profile](https://help.housecallpro.com/en/articles/9764383-customer-profile-overview) | 5 |
| G | [Housecall Pro, Directions](https://help.housecallpro.com/en/articles/2822808-directions-to-jobs-estimates) | 3 |
| G | [Housecall Pro, Mobile FAQ](https://help.housecallpro.com/en/articles/4747652-housecall-pro-mobile-faq) | 4 |
| G | [HubSpot, Records на телефоне](https://knowledge.hubspot.com/mobile/work-with-records-in-the-hubspot-mobile-app) | 6 |
| G | [HubSpot, Records](https://knowledge.hubspot.com/records/work-with-records) | 5 |
| G | [Shopify, шаблон Details](https://shopify.dev/docs/api/app-home/latest/patterns/templates/details) | 5 |
| G | [Shopify, шаблон Resource index](https://shopify.dev/docs/api/app-home/latest/patterns/templates/resource-index) | 3 |
| G | [Salesforce Trailhead](https://trailhead.salesforce.com/content/learn/modules/lex_customization/lex_customization_page_layouts) | 4 |
| G | [ServiceTitan, Customer и Location](https://help.servicetitan.com/docs/customer-and-location-records-overview) | 6 |
| G | [ServiceTitan, Job в телефоне](https://help.servicetitan.com/docs/explore-job-details-and-actions-in-fma) | 6 |

Группы: A1, A2 — процесс; B1, B2 — структура; C1, C3 — навигация и экран; G — карточки CRM; D — качество.
