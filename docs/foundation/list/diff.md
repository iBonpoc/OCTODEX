# Полный список: сверка источников

Статус: этап 0, считает `list/build.py` · не править руками.

**Разобрано 0 из 743.** В счёт не идут: «вещи в данных» (их разбирает позиция «Вещи») и экраны, которые уже названы карточкой.

| Вид | Строк | Источники спорят | Снимали или обходили не всё |
|---|---|---|---|
| экран | 95 | 12 | 16 |
| раздел настроек | 8 | 0 | 0 |
| карточка | 23 | 0 | 3 |
| окно | 153 | 0 | 71 |
| меню | 19 | 0 | 3 |
| вопрос | 22 | 0 | 6 |
| меню «＋» | 16 | 0 | 0 |
| меню «?» | 102 | 0 | 0 |
| меню «⋯» | 20 | 0 | 0 |
| документ PDF | 8 | 0 | 0 |
| вкладка | 22 | 1 | 6 |
| уведомление в приложении | 9 | 1 | 0 |
| push на телефон | 11 | 0 | 0 |
| готовый текст SMS и письма | 5 | 0 | 0 |
| письмо клиенту само | 3 | 0 | 0 |
| вещь в данных | 177 | 122 | 0 |
| состояния файла | 246 | 0 | 0 |
| **Всего** | **939** | **136** | **105** |

Решений основателя: 1333. Открытых задач: 959, из них вне групп #5667: 10 — #5672, #5674, #5676, #5679, #5680, #5689, #5692, #5693, #5694, #5695.

## Расхождения

| № | Вид | Что | Где | Что не так |
|---|---|---|---|---|
| Э1 | экран | переадресация на начало | `/` | не снят; обход не дошёл |
| Э2 | экран | Вход в GoRix | `/auth/callback` | обход не дошёл |
| Э3 | экран | Создание компании при входе | `/auth/company` | обход не дошёл |
| Э4 | экран | Приглашение в команду | `/auth/invite` | обход не дошёл |
| Э6 | экран | Условия | `/auth/terms` | обход не дошёл |
| Э7 | экран | Чем вы занимаетесь? | `/auth/trade` | обход не дошёл |
| Э8 | экран | переадресация на /messages | `/calls` | обход не дошёл |
| Э19 | экран | Раздел настроек компании | `/company/[section]` | не снят; обход не дошёл |
| Э29 | экран | карточка: Кредит-нота (возврат) | `/credit-note/[id]` | обход не дошёл |
| Э37 | экран | Форма заявки для клиента | `/f/[token]` | обход не дошёл |
| Э39 | экран | переадресация на /invoice | `/finance` | обход не дошёл |
| Э41 | экран | переадресация на /leads | `/inbox` | обход не дошёл |
| Э54 | экран | карточка: Переписка | `/messages/[key]` | обход не дошёл |
| Э62 | экран | карточка: Страница клиента /p/ | `/p/[token]` | обход не дошёл |
| Э72 | экран | переадресация на /settings/profile | `/settings` | обход не дошёл |
| Э76 | экран | переадресация на /purchase-orders | `/suppliers` | обход не дошёл |
| Э84 | экран | gutters · /module/gutters/new | `/module/gutters/new` | нет в списке по коду |
| Э85 | экран | gutters · /module/gutters/settings | `/module/gutters/settings` | нет в списке по коду |
| Э86 | экран | gutters · /module/gutters/settings-downspout | `/module/gutters/settings-downspout` | нет в списке по коду |
| Э87 | экран | (назвать) | `/module/gutters/settings-estimate` | нет в списке по коду; не снят |
| Э88 | экран | gutters · /module/gutters/settings-gutter | `/module/gutters/settings-gutter` | нет в списке по коду |
| Э89 | экран | gutters · /module/gutters/settings-hangers | `/module/gutters/settings-hangers` | нет в списке по коду |
| Э90 | экран | (назвать) | `/module/gutters/settings-measure` | нет в списке по коду; не снят |
| Э91 | экран | (назвать) | `/module/gutters/settings-more` | нет в списке по коду; не снят |
| Э92 | экран | gutters · /module/gutters/start | `/module/gutters/start` | нет в списке по коду; обход не дошёл |
| Э93 | экран | Новая позиция каталога | `/catalog/new` | нет в списке по коду |
| Э94 | экран | Новый заказ поставщику | `/purchase-order/new` | нет в списке по коду |
| Э95 | экран | Новый поставщик | `/suppliers/new` | нет в списке по коду |
| К11 | карточка | Кредит-нота (возврат) | `/credit-note/[id]` | есть не во всех источниках |
| К19 | карточка | Переписка | `/messages/[key]` | есть не во всех источниках |
| К23 | карточка | Страница клиента /p/ | `/p/[token]` | есть не во всех источниках |
| О2 | окно | (меняется) Изменение заказа · подпись клиента | `app/change-order/[id].tsx:314 · ChangeOrderView` | обход не дошёл |
| О6 | окно | Ключ для Zapier | `app/company/intake.tsx:237 · CompanyIntake` | обход не дошёл |
| О7 | окно | Новый ключ / Сменить ссылку | `app/company/intake.tsx:250 · CompanyIntake` | обход не дошёл |
| О8 | окно | Заявка ждёт решения | `app/company/intake.tsx:265 · CompanyIntake` | не снято |
| О13 | окно | Выбрать: {what} | `app/purchase-order/[id].tsx:717 · PurchaseOrderScreen` | обход не дошёл |
| О14 | окно | Отменить заказ | `app/purchase-order/[id].tsx:723 · PurchaseOrderScreen` | обход не дошёл |
| О15 | окно | Отметить получение | `app/purchase-order/[id].tsx:731 · PurchaseOrderScreen` | обход не дошёл |
| О17 | окно | Удалить учётную запись навсегда? | `app/settings/delete-account.tsx:255 · DeleteAccount` | обход не дошёл |
| О20 | окно | Ссылка-приглашение | `app/team.tsx:184 · LinkSheet` | обход не дошёл |
| О21 | окно | Приглашён | `app/team.tsx:260 · InviteSheet` | обход не дошёл |
| О22 | окно | Отключён / Сотрудник | `app/team.tsx:355 · MemberSheet` | обход не дошёл |
| О23 | окно | Фото | `app/visit/[id].tsx:753 · VisitScreen` | обход не дошёл |
| О25 | окно | Компании | `features/CompanySwitcher.tsx:138 · CompanySheetHost` | обход не дошёл |
| О27 | окно | (меняется) Редактор сметы · смету изменили на другом устройстве | `features/EstimateConflictSheet.tsx:47 · VersionSheet` | обход не дошёл |
| О28 | окно | (меняется) Смета, подписана клиентом · «Не подписывать — изменить» (причина) | `features/EstimateReasonSheet.tsx:39 · EstimateReasonSheet` | обход не дошёл |
| О36 | окно | Фото не добавились | `features/PhotoSourceSheet.tsx:33 · PhotoFailedSheet` | обход не дошёл |
| О37 | окно | (меняется) Выезд · просмотр фото | `features/PhotoStrip.tsx:128 · PhotoStrip` | обход не дошёл |
| О40 | окно | Ждут даты · {n} | `features/PlanParts.tsx:337 · WaitingSheet` | обход не дошёл |
| О43 | окно | Цена | `features/QuickPriceSheet.tsx:88 · QuickPriceSheet` | обход не дошёл |
| О45 | окно | (меняется) Тост с «Вернуть» | `features/ServiceCategoryPicker.tsx:193 · EditSheet` | обход не дошёл |
| О48 | окно | Перед выходом | `features/SignOutAskView.tsx:48 · useSignOutAsk` | обход не дошёл |
| О49 | окно | (меняется) SignatureFullscreen | `features/SignatureFullscreen.tsx:116 · SignatureFullscreen` | не снято; обход не дошёл |
| О51 | окно | Оплата картой | `features/SimulatedCheckout.tsx:37 · SimulatedCheckout` | обход не дошёл |
| О53 | окно | Поставщик {name} | `features/SupplierTaxAsk.tsx:22 · SupplierTaxAsk` | обход не дошёл |
| О54 | окно | Какую ссылку заменить? | `features/ThumbtackScreen.tsx:444 · ThumbtackScreen` | обход не дошёл |
| О58 | окно | (меняется) Календарь · форма выезда на оценку | `features/VisitForm.tsx:276 · VisitFormSheet` | обход не дошёл |
| О59 | окно | (меняется) NotifySheet | `features/VisitForm.tsx:304 · NotifySheet` | не снято; обход не дошёл |
| О61 | окно | (меняется) Тост с «Вернуть» | `features/VisitForm.tsx:358 · CancelNotifySheet` | обход не дошёл |
| О63 | окно | (меняется) Тост с «Вернуть» | `features/VisitForm.tsx:390 · CancelVisitSheet` | обход не дошёл |
| О65 | окно | Нужен доступ к камере | `features/cameraAccess.tsx:63 · CameraAccessHost` | обход не дошёл |
| О67 | окно | (меняется) Изменение заказа · клиент отказался | `features/changeOrder/DeclineSheet.tsx:33 · DeclineSheet` | обход не дошёл |
| О68 | окно | Какой адрес? | `features/client/ClientCard.tsx:466 · ClientObject` | обход не дошёл |
| О69 | окно | Дубль клиента | `features/client/ClientDuplicates.tsx:82 · MergeSheet` | обход не дошёл |
| О73 | окно | (меняется) PropertySheet | `features/client/PropertySheets.tsx:61 · PropertySheet` | не снято; обход не дошёл |
| О75 | окно | (меняется) Тост с «Вернуть» | `features/client/PropertySheets.tsx:129 · AccessSheet` | обход не дошёл |
| О77 | окно | (меняется) Объект · люди объекта | `features/client/PropertySheets.tsx:163 · PropertyPeopleSheet` | обход не дошёл |
| О81 | окно | Сведения | `features/estimate/DraftScreen.tsx:129 · Draft` | не снято; обход не дошёл |
| О83 | окно | Из каталога | `features/estimate/EstimateBuilder.tsx:2732 · EstimateBuilder` | не снято; обход не дошёл |
| О84 | окно | (меняется) EstimateBuilder | `features/estimate/EstimateBuilder.tsx:2748 · EstimateBuilder` | не снято; обход не дошёл |
| О85 | окно | (меняется) EstimateBuilder | `features/estimate/EstimateBuilder.tsx:2769 · EstimateBuilder` | не снято; обход не дошёл |
| О86 | окно | Налог будет считаться на всю сумму | `features/estimate/EstimateBuilder.tsx:2790 · EstimateBuilder` | не снято; обход не дошёл |
| О87 | окно | Удалить черновик? | `features/estimate/EstimateBuilder.tsx:2812 · EstimateBuilder` | не снято; обход не дошёл |
| О88 | окно | С чего начать? | `features/estimate/EstimateBuilder.tsx:2825 · EstimateBuilder` | не снято; обход не дошёл |
| О89 | окно | (меняется) Редактор сметы · изменить связанные количества (downspout) | `features/estimate/LinkedQtySheet.tsx:31 · LinkedQtySheet` | обход не дошёл |
| О94 | окно | Отправить клиенту | `features/estimate/send/SendSheet.tsx:173 · SendSheet` | обход не дошёл |
| О95 | окно | PDF | `features/estimate/useEstimateActions.tsx:140 · useEstimateActions` | обход не дошёл |
| О100 | окно | Аннулировать счёт | `features/invoice/VoidInvoice.tsx:74 · useVoidInvoice` | обход не дошёл |
| О112 | окно | Потерян или подождать? | `features/lead/LeadSheets.tsx:192 · LostOrWaitSheet` | обход не дошёл |
| О113 | окно | Источник / Новый источник | `features/lead/SourcePicker.tsx:96 · SourceSheet` | не снято |
| О115 | окно | Зачесть {amount} в счёт | `features/payments/AdvanceSheet.tsx:69 · AdvanceSheet` | обход не дошёл |
| О116 | окно | Вернуть деньги | `features/payments/CreditNoteSheet.tsx:168 · CreditNoteSheet` | обход не дошёл |
| О120 | окно | Вернуть деньги | `features/payments/RefundSheet.tsx:147 · RefundSheet` | обход не дошёл |
| О124 | окно | (меняется) Клиент/объект · какой замер открыть | `modules/ModulePlaces.tsx:53 · useModulePress` | обход не дошёл |
| О125 | окно | (меняется) Чертёж · «Проверка чертежа» | `modules/gutters/draw/ChecksSheet.tsx:120 · ChecksSheet` | обход не дошёл |
| О126 | окно | (меняется) Чертёж · окно выбранного gutter | `modules/gutters/draw/DrawScreen.tsx:3604 · DrawCanvas` | обход не дошёл |
| О127 | окно | (меняется) DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:3621 · DrawCanvas` | не снято; обход не дошёл |
| О129 | окно | (меняется) Чертёж · окно угла | `modules/gutters/draw/DrawScreen.tsx:3781 · DrawCanvas` | обход не дошёл |
| О130 | окно | (меняется) Чертёж · «Слои» | `modules/gutters/draw/DrawScreen.tsx:3809 · DrawCanvas` | обход не дошёл |
| О131 | окно | (меняется) Чертёж · «?» (как рисовать) | `modules/gutters/draw/DrawScreen.tsx:3828 · DrawCanvas` | обход не дошёл |
| О132 | окно | (меняется) Чертёж · «?» (как рисовать) | `modules/gutters/draw/DrawScreen.tsx:3829 · DrawCanvas` | обход не дошёл |
| О133 | окно | (меняется) Чертёж · окно «Длина желоба» после черты | `modules/gutters/draw/InputWindow.tsx:61 · InputWindow` | обход не дошёл |
| О134 | окно | (меняется) Чертёж · окно «Длина желоба» после черты | `modules/gutters/draw/InputWindow.tsx:64 · InputWindow` | обход не дошёл |
| О135 | окно | Адрес клиента {name} | `modules/gutters/draw/LinkSheet.tsx:150 · LinkSheet` | обход не дошёл |
| О140 | окно | По какому адресу? | `modules/gutters/list/NewScreen.tsx:109 · NewScreen` | обход не дошёл |
| О141 | окно | (меняется) Цены Gutters · «Нет позиции»: выбрать из каталога | `modules/gutters/prices/PricesScreen.tsx:305 · GutterPricesScreen` | обход не дошёл |
| О142 | окно | (меняется) Цены Gutters · вопрос о позициях со своим поставщиком | `modules/gutters/prices/SupplierGroups.tsx:161 · SupplierGroups` | обход не дошёл |
| О143 | окно | (меняется) Цены Gutters · «Одна цена на все цвета» | `modules/gutters/prices/TransitionSheet.tsx:55 · TransitionSheet` | обход не дошёл |
| О146 | окно | (меняется) Настройки Gutters · «Виды и размеры» | `modules/gutters/settings/useGutterSettings.tsx:202 · OfferSheet` | обход не дошёл |
| О148 | окно | Документы бригады | `modules/gutters/view/ViewScreen.tsx:747 · MeasurementView` | обход не дошёл |
| О152 | окно | (меняется) Drawer | `nav/NavMenu.tsx:130 · Drawer` | не снято; обход не дошёл |
| О153 | окно | Вас убрали из компании | `nav/RemovedCompanyNotice.tsx:52 · RemovedCompanyNotice` | обход не дошёл |
| М5 | меню | (меняется) Карточка работы · «⋯» заметки | `features/NotesBlock.tsx:131 · useNoteActions` | обход не дошёл |
| М7 | меню | (меняется) Конструктор сметы · позиций пока нет | `features/estimate/EstimateBuilder.tsx:2321 · EstimateBuilder` | обход не дошёл |
| М16 | меню | (меняется) Чертёж · окно длины, выбор единиц | `modules/gutters/draw/LengthBody.tsx:75 · UnitPick` | обход не дошёл |
| В2 | вопрос | Применить наценку {pct}? | `app/company/[section].tsx:140 · CompanySection` | обход не дошёл |
| В5 | вопрос | Пришло больше, чем заказано / Принять / Отмена | `app/purchase-order/[id].tsx:434 · PurchaseOrderScreen` | обход не дошёл |
| В15 | вопрос | Клиент уже подписал / Сохранить и снять подпись / Сделать копию с правками / Наз | `features/estimate/EstimateBuilder.tsx:1613 · EstimateBuilder` | не снято; обход не дошёл |
| В16 | вопрос | Сохранить смету в минус? | `features/estimate/EstimateBuilder.tsx:1644 · EstimateBuilder` | не снято; обход не дошёл |
| В17 | вопрос | Смета уже подписана / Клиент уже подписал | `features/estimate/EstimateBuilder.tsx:1968 · EstimateBuilder` | не снято; обход не дошёл |
| В18 | вопрос | Аннулировать счёт | `features/invoice/VoidInvoice.tsx:59 · useVoidInvoice` | обход не дошёл |
| Т15 | вкладка | leads | `/leads` | только в обходе, назвать |
| Т16 | вкладка | estimates | `/module/gutters/view` | обход не дошёл |
| Т17 | вкладка | history | `/module/gutters/view` | обход не дошёл |
| Т19 | вкладка | photos | `/module/gutters/view` | обход не дошёл |
| Т20 | вкладка | estimates | `«Деньги»` | обход не дошёл |
| Т21 | вкладка | invoices | `«Деньги»` | обход не дошёл |
| Т22 | вкладка | payments | `«Деньги»` | обход не дошёл |
| У9 | уведомление в приложении | visit.late | `колокольчик` | только в приложении |
