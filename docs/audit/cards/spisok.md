# Список: карточки, экраны, окна

Статус: факты, без предложений · #5151, #5689 · по коду `main` febfb86. Номера постоянные, новые добавляются в конец: К — карточка, Э — экран, О — окно, М — меню, В — вопрос «да / нет».

## Карточки

| № | Карточка | Адрес |
|---|---|---|
| К1 | Лид | `/lead/[id]` |
| К2 | Клиент | `/client/[id]` |
| К3 | Адрес | `/property/[id]` |
| К4 | Замер (Gutters) | `/module/gutters/view` |
| К5 | Смета | `/estimate/[id], черновик — /estimate/new?id=` |
| К6 | Изменение заказа | `/change-order/[id]` |
| К7 | Работа | `/job/[id]` |
| К8 | Выезд | `/visit/[id]` |
| К9 | Счёт | `/invoice/[id]` |
| К10 | Оплата и чек | `/receipt/[id]` |
| К11 | Кредит-нота (возврат) | `/credit-note/[id]` |
| К12 | Расход | `/expense/[id]` |
| К13 | Заказ поставщику | `/purchase-order/[id]` |
| К14 | Поставщик | `/suppliers/[id]` |
| К15 | Позиция каталога | `/catalog/[id]` |
| К16 | Шаблон сметы | своего адреса нет, строка в /estimate/templates |
| К17 | Чек-лист (шаблон) | `/company/checklist/[id]` |
| К18 | Задача | своего адреса нет, окно |
| К19 | Переписка | `/messages/[key]` |
| К20 | Звонок | своего адреса нет, окно и событие в ленте |
| К21 | Сотрудник | своего адреса нет, окно в /team |
| К22 | Фото и файлы | `/client/files/[id]` |
| К23 | Страница клиента /p/ | `/p/[token]` |

Записи, у которых нет ни своего экрана, ни своей строки здесь: заметка, метка, аванс, возврат денег, приглашение, источник лида, тип работы, направление — они живут в окнах ниже.

## Экраны (95)

| № | Название | Адрес |
|---|---|---|
| Э1 | переадресация на начало | `/` |
| Э2 | Вход в GoRix | `/auth/callback` |
| Э3 | Создание компании при входе | `/auth/company` |
| Э4 | Приглашение в команду | `/auth/invite` |
| Э5 | Вход в GoRix | `/auth/sign-in` |
| Э6 | Условия | `/auth/terms` |
| Э7 | Чем вы занимаетесь? | `/auth/trade` |
| Э8 | переадресация на /messages | `/calls` |
| Э9 | Каталог | `/catalog` |
| Э10 | карточка: Позиция каталога | `/catalog/[id]` |
| Э11 | карточка: Изменение заказа | `/change-order/[id]` |
| Э12 | карточка: Клиент | `/client/[id]` |
| Э13 | Новый клиент | `/client/edit` |
| Э14 | карточка: Фото и файлы | `/client/files/[id]` |
| Э15 | Импорт из CSV | `/client/import` |
| Э16 | Импорты | `/client/imports` |
| Э17 | Клиенты | `/clients` |
| Э18 | Настройки компании | `/company` |
| Э19 | Раздел настроек компании | `/company/[section]` |
| Э20 | карточка: Чек-лист (шаблон) | `/company/checklist/[id]` |
| Э21 | Чек-листы | `/company/checklists` |
| Э22 | Приём заявок | `/company/intake` |
| Э23 | Подключение площадки | `/company/intake/[provider]` |
| Э24 | Лиды | `/company/leads` |
| Э25 | Модули | `/company/modules` |
| Э26 | Модуль | `/company/modules/[key]` |
| Э27 | Онлайн-оплата | `/company/payments` |
| Э28 | Расписание | `/company/schedule` |
| Э29 | карточка: Кредит-нота (возврат) | `/credit-note/[id]` |
| Э30 | карточка: Смета | `/estimate/[id]` |
| Э31 | Новая смета | `/estimate/new` |
| Э32 | Моя подпись | `/estimate/signature` |
| Э33 | Шаблоны смет | `/estimate/templates` |
| Э34 | Деньги | `/estimates` |
| Э35 | карточка: Расход | `/expense/[id]` |
| Э36 | Расход по чеку | `/expense/new` |
| Э37 | Форма заявки для клиента | `/f/[token]` |
| Э38 | Разбор цифры с «Главной» | `/figures/[metric]` |
| Э39 | переадресация на /invoice | `/finance` |
| Э40 | Помощь и поддержка | `/help` |
| Э41 | переадресация на /leads | `/inbox` |
| Э42 | Деньги | `/invoice` |
| Э43 | карточка: Счёт | `/invoice/[id]` |
| Э44 | карточка: Работа | `/job/[id]` |
| Э45 | Новая работа | `/job/new` |
| Э46 | Материалы | `/job/plan` |
| Э47 | Запланировать работу | `/job/schedule` |
| Э48 | Работы | `/jobs` |
| Э49 | карточка: Лид | `/lead/[id]` |
| Э50 | Новый лид | `/lead/new` |
| Э51 | Лиды | `/leads` |
| Э52 | Правовой текст | `/legal/[doc]` |
| Э53 | Сообщения | `/messages` |
| Э54 | карточка: Переписка | `/messages/[key]` |
| Э55 | Холст чертежа | `/module/gutters/draw` |
| Э56 | Gutters | `/module/gutters/list` |
| Э57 | Цены и прайс | `/module/gutters/prices` |
| Э58 | карточка: Замер (Gutters) | `/module/gutters/view` |
| Э59 | Расходы | `/money` |
| Э60 | Ещё | `/more` |
| Э61 | Уведомления | `/notifications` |
| Э62 | карточка: Страница клиента /p/ | `/p/[token]` |
| Э63 | Деньги | `/payments` |
| Э64 | Календарь | `/plan` |
| Э65 | карточка: Адрес | `/property/[id]` |
| Э66 | карточка: Заказ поставщику | `/purchase-order/[id]` |
| Э67 | Закупки и поставщики | `/purchase-orders` |
| Э68 | карточка: Оплата и чек | `/receipt/[id]` |
| Э69 | Отчёты | `/reports` |
| Э70 | Отчёт | `/reports/[id]` |
| Э71 | Поиск | `/search` |
| Э72 | переадресация на /settings/profile | `/settings` |
| Э73 | Удалить учётную запись | `/settings/delete-account` |
| Э74 | Профиль и настройки | `/settings/profile` |
| Э75 | Корзина | `/settings/trash` |
| Э76 | переадресация на /purchase-orders | `/suppliers` |
| Э77 | карточка: Поставщик | `/suppliers/[id]` |
| Э78 | Задачи | `/tasks` |
| Э79 | Команда | `/team` |
| Э80 | Главная | `/today` |
| Э81 | Требует действия | `/triage` |
| Э82 | карточка: Выезд | `/visit/[id]` |
| Э83 | Главная | `/visits` |
| Э84 | Новая позиция | `/catalog/new` |
| Э85 | Новый замер | `/module/gutters/new` |
| Э86 | Настройки Gutters | `/module/gutters/settings` |
| Э87 | Downspout | `/module/gutters/settings-downspout` |
| Э88 | Смета и закупка | `/module/gutters/settings-estimate` |
| Э89 | Gutter | `/module/gutters/settings-gutter` |
| Э90 | Крепления | `/module/gutters/settings-hangers` |
| Э91 | Замер | `/module/gutters/settings-measure` |
| Э92 | Дополнительно | `/module/gutters/settings-more` |
| Э93 | Замер gutter | `/module/gutters/start` |
| Э94 | Новый заказ | `/purchase-order/new` |
| Э95 | Новый поставщик | `/suppliers/new` |

## Окна (153)

| № | Заголовок | Компонент | Где в коде |
|---|---|---|---|
| О1 | Не пришло письмо? | SignIn | `app/auth/sign-in.tsx:433` |
| О2 | (заголовок меняется) | ChangeOrderView | `app/change-order/[id].tsx:314` |
| О3 | (заголовок меняется) | ImportClients | `app/client/import.tsx:370` |
| О4 | Отменить импорт | Imports | `app/client/imports.tsx:120` |
| О5 | Выбрать услуги | TemplateForm | `app/company/checklist/[id].tsx:199` |
| О6 | Ключ для Zapier | CompanyIntake | `app/company/intake.tsx:237` |
| О7 | Новый ключ / Сменить ссылку | CompanyIntake | `app/company/intake.tsx:250` |
| О8 | Заявка ждёт решения | CompanyIntake | `app/company/intake.tsx:265` |
| О9 | Кому назначать новые лиды | CompanyLeads | `app/company/leads.tsx:104` |
| О10 | (заголовок меняется) | EstimateTemplates | `app/estimate/templates.tsx:148` |
| О11 | Выбрать клиента | NewJob | `app/job/new.tsx:288` |
| О12 | (заголовок меняется) | NewJob | `app/job/new.tsx:331` |
| О13 | Выбрать: {what} | PurchaseOrderScreen | `app/purchase-order/[id].tsx:717` |
| О14 | Отменить заказ | PurchaseOrderScreen | `app/purchase-order/[id].tsx:723` |
| О15 | Отметить получение | PurchaseOrderScreen | `app/purchase-order/[id].tsx:731` |
| О16 | Кому передать «{name}» | DeleteAccount | `app/settings/delete-account.tsx:235` |
| О17 | Удалить учётную запись навсегда? | DeleteAccount | `app/settings/delete-account.tsx:255` |
| О18 | Налог {pct}% — применить к {n} поз.? | SupplierScreen | `app/suppliers/[id].tsx:221` |
| О19 | Пригласить | Team | `app/team.tsx:140` |
| О20 | Ссылка-приглашение | LinkSheet | `app/team.tsx:184` |
| О21 | Приглашён | InviteSheet | `app/team.tsx:260` |
| О22 | Отключён / Сотрудник | MemberSheet | `app/team.tsx:355` |
| О23 | Фото | VisitScreen | `app/visit/[id].tsx:753` |
| О24 | Клиента нет дома? | VisitScreen | `app/visit/[id].tsx:759` |
| О25 | Компании | CompanySheetHost | `features/CompanySwitcher.tsx:138` |
| О26 | Счёт на этап | ContractStatement | `features/ContractStatement.tsx:290` |
| О27 | (заголовок меняется) | VersionSheet | `features/EstimateConflictSheet.tsx:47` |
| О28 | (заголовок меняется) | EstimateReasonSheet | `features/EstimateReasonSheet.tsx:39` |
| О29 | (заголовок меняется) | EventSheetBody | `features/EventForm.tsx:115` |
| О30 | Позиция | JobLinesBlock | `features/JobLinesBlock.tsx:184` |
| О31 | (заголовок меняется) | MaterialForm | `features/JobMaterialSheet.tsx:118` |
| О32 | Тип работы | JobPickSheets | `features/JobTypeTags.tsx:56` |
| О33 | Метки | JobPickSheets | `features/JobTypeTags.tsx:66` |
| О34 | Делиться геопозицией во время выезда? | LocationConsentSheet | `features/LocationParts.tsx:70` |
| О35 | Добавить фото | PhotoSourceSheet | `features/PhotoSourceSheet.tsx:16` |
| О36 | Фото не добавились | PhotoFailedSheet | `features/PhotoSourceSheet.tsx:33` |
| О37 | (заголовок меняется) | PhotoStrip | `features/PhotoStrip.tsx:128` |
| О38 | Отложить до дня | PickDaySheet | `features/PickDaySheet.tsx:23` |
| О39 | Не назначено · {n} | UnassignedSheet | `features/PlanParts.tsx:307` |
| О40 | Ждут даты · {n} | WaitingSheet | `features/PlanParts.tsx:337` |
| О41 | Что записать | PlanAddSheet | `features/PlanParts.tsx:395` |
| О42 | Отправили? / Отправить поставщику | usePoSend | `features/PoSendSheet.tsx:155` |
| О43 | Цена | QuickPriceSheet | `features/QuickPriceSheet.tsx:88` |
| О44 | Направление | ServiceCategorySheet | `features/ServiceCategoryPicker.tsx:89` |
| О45 | (заголовок меняется) | EditSheet | `features/ServiceCategoryPicker.tsx:193` |
| О46 | (заголовок меняется) | EditSheet | `features/ServiceCategoryPicker.tsx:209` |
| О47 | Установить на телефон | SetupBlock | `features/SetupCards.tsx:71` |
| О48 | Перед выходом | useSignOutAsk | `features/SignOutAskView.tsx:48` |
| О49 | (заголовок меняется) | SignatureFullscreen | `features/SignatureFullscreen.tsx:116` |
| О50 | Отправить клиенту копию | CopySheet | `features/SignedCopy.tsx:166` |
| О51 | Оплата картой | SimulatedCheckout | `features/SimulatedCheckout.tsx:37` |
| О52 | Выберите поставщика | SupplierPicker | `features/SupplierParts.tsx:78` |
| О53 | Поставщик {name} | SupplierTaxAsk | `features/SupplierTaxAsk.tsx:22` |
| О54 | Какую ссылку заменить? | ThumbtackScreen | `features/ThumbtackScreen.tsx:444` |
| О55 | Нет фото до работы / Не заполнено: {n} | MissingSheet | `features/VisitChecklist.tsx:181` |
| О56 | Шаблоны чек-листов | ChecklistEditor | `features/VisitChecklist.tsx:286` |
| О57 | Пункт чек-листа | EditItemSheet | `features/VisitChecklist.tsx:339` |
| О58 | (заголовок меняется) | VisitFormSheet | `features/VisitForm.tsx:276` |
| О59 | (заголовок меняется) | NotifySheet | `features/VisitForm.tsx:304` |
| О60 | Сообщить клиенту? | NotifySheet | `features/VisitForm.tsx:330` |
| О61 | (заголовок меняется) | CancelNotifySheet | `features/VisitForm.tsx:358` |
| О62 | Сообщить клиенту об отмене? | CancelNotifySheet | `features/VisitForm.tsx:368` |
| О63 | (заголовок меняется) | CancelVisitSheet | `features/VisitForm.tsx:390` |
| О64 | Отменить выезд | CancelVisitSheet | `features/VisitForm.tsx:401` |
| О65 | Нужен доступ к камере | CameraAccessHost | `features/cameraAccess.tsx:63` |
| О66 | Из каталога / Изменение заказа | ChangeOrderSheet | `features/changeOrder/ChangeOrderSheet.tsx:254` |
| О67 | (заголовок меняется) | DeclineSheet | `features/changeOrder/DeclineSheet.tsx:33` |
| О68 | Какой адрес? | ClientObject | `features/client/ClientCard.tsx:466` |
| О69 | Дубль клиента | MergeSheet | `features/client/ClientDuplicates.tsx:82` |
| О70 | Контакты клиента | PeopleEditSheet | `features/client/ClientSheets.tsx:190` |
| О71 | Метки | TagsSheet | `features/client/ClientSheets.tsx:272` |
| О72 | Статус клиента | StatusSheet | `features/client/ClientSheets.tsx:327` |
| О73 | (заголовок меняется) | PropertySheet | `features/client/PropertySheets.tsx:61` |
| О74 | Изменить объект / Новый адрес / Новый объект | PropertySheet | `features/client/PropertySheets.tsx:79` |
| О75 | (заголовок меняется) | AccessSheet | `features/client/PropertySheets.tsx:129` |
| О76 | Доступ | AccessSheet | `features/client/PropertySheets.tsx:139` |
| О77 | (заголовок меняется) | PropertyPeopleSheet | `features/client/PropertySheets.tsx:163` |
| О78 | Люди объекта | PropertyPeopleSheet | `features/client/PropertySheets.tsx:172` |
| О79 | Записать звонок | CallSheetBody | `features/comms/CallSheet.tsx:73` |
| О80 | Новое сообщение | MessageSheetBody | `features/comms/MessageSheet.tsx:96` |
| О81 | Сведения | Draft | `features/estimate/DraftScreen.tsx:129` |
| О82 | Чертёж для клиента | PickSheet | `features/estimate/DrawingPagePick.tsx:59` |
| О83 | Из каталога | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:2732` |
| О84 | (заголовок меняется) | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:2748` |
| О85 | (заголовок меняется) | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:2769` |
| О86 | Налог будет считаться на всю сумму | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:2790` |
| О87 | Удалить черновик? | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:2812` |
| О88 | С чего начать? | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:2825` |
| О89 | (заголовок меняется) | LinkedQtySheet | `features/estimate/LinkedQtySheet.tsx:31` |
| О90 | Условия / Примечания | NotesTerms | `features/estimate/NotesTermsView.tsx:89` |
| О91 | Как работают варианты | OptionsCard | `features/estimate/OptionsCard.tsx:169` |
| О92 | Название варианта | OptionsCard | `features/estimate/OptionsCard.tsx:194` |
| О93 | Сохранить как шаблон | SaveTemplateSheet | `features/estimate/card/SaveTemplateSheet.tsx:36` |
| О94 | Отправить клиенту | SendSheet | `features/estimate/send/SendSheet.tsx:173` |
| О95 | PDF | useEstimateActions | `features/estimate/useEstimateActions.tsx:140` |
| О96 | Из каталога | CatalogPicker | `features/estimatePickers.tsx:43` |
| О97 | (заголовок меняется) | ClientPicker | `features/estimatePickers.tsx:111` |
| О98 | Напомнить клиенту | InvoiceObject | `features/invoice/InvoiceCard.tsx:460` |
| О99 | Напоминание {i} из {n} | useRemindQueue | `features/invoice/RemindQueueSheet.tsx:86` |
| О100 | Аннулировать счёт | useVoidInvoice | `features/invoice/VoidInvoice.tsx:74` |
| О101 | Отменить работу | CancelJobSheet | `features/job/CancelJob.tsx:44` |
| О102 | Закрыть лид | CloseSheet | `features/lead/CloseSheet.tsx:33` |
| О103 | Сделать клиентом | LeadObject | `features/lead/LeadCard.tsx:543` |
| О104 | Контакт | ContactSheet | `features/lead/LeadParts.tsx:248` |
| О105 | Адрес работ | AddressSheet | `features/lead/LeadParts.tsx:280` |
| О106 | Что нужно клиенту | RequestSheet | `features/lead/LeadParts.tsx:340` |
| О107 | Цена лида | CostSheet | `features/lead/LeadParts.tsx:398` |
| О108 | Кто ведёт | AssigneeSheet | `features/lead/LeadParts.tsx:414` |
| О109 | Дозвонились? | CallResultSheet | `features/lead/LeadSheets.tsx:60` |
| О110 | Что дальше? | NextStepSheet | `features/lead/LeadSheets.tsx:91` |
| О111 | Отложить | SnoozeSheet | `features/lead/LeadSheets.tsx:171` |
| О112 | Потерян или подождать? | LostOrWaitSheet | `features/lead/LeadSheets.tsx:192` |
| О113 | Источник / Новый источник | SourceSheet | `features/lead/SourcePicker.tsx:96` |
| О114 | Похоже, клиент уже есть | useMatchQuestion | `features/lead/matchQuestion.tsx:183` |
| О115 | Зачесть {amount} в счёт | AdvanceSheet | `features/payments/AdvanceSheet.tsx:69` |
| О116 | Вернуть деньги | CreditNoteSheet | `features/payments/CreditNoteSheet.tsx:168` |
| О117 | Квитанция | PaySheet | `features/payments/PaySheet.tsx:160` |
| О118 | Принять оплату | PaySheet | `features/payments/PaySheet.tsx:220` |
| О119 | Новый способ оплаты / Способ оплаты | PayWaysEditor | `features/payments/PayWaysEditor.tsx:156` |
| О120 | Вернуть деньги | RefundSheet | `features/payments/RefundSheet.tsx:147` |
| О121 | Кому назначить | AssignSheet | `features/sheets.tsx:47` |
| О122 | Ответить / Напомнить о смете | ReplySheet | `features/sheets.tsx:111` |
| О123 | Задача / Новая задача | TaskSheetBody | `features/tasks/TaskSheet.tsx:127` |
| О124 | (заголовок меняется) | useModulePress | `modules/ModulePlaces.tsx:53` |
| О125 | (заголовок меняется) | ChecksSheet | `modules/gutters/draw/ChecksSheet.tsx:120` |
| О126 | (заголовок меняется) | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:3604` |
| О127 | (заголовок меняется) | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:3621` |
| О128 | (заголовок меняется) | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:3765` |
| О129 | (заголовок меняется) | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:3781` |
| О130 | (заголовок меняется) | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:3809` |
| О131 | (заголовок меняется) | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:3828` |
| О132 | (заголовок меняется) | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:3829` |
| О133 | (заголовок меняется) | InputWindow | `modules/gutters/draw/InputWindow.tsx:61` |
| О134 | (заголовок меняется) | InputWindow | `modules/gutters/draw/InputWindow.tsx:64` |
| О135 | Адрес клиента {name} | LinkSheet | `modules/gutters/draw/LinkSheet.tsx:150` |
| О136 | Новый чертёж | NewDrawingAsk | `modules/gutters/draw/NewDrawingAsk.tsx:45` |
| О137 | Не выбрано | OpenChoicesSheet | `modules/gutters/draw/OpenChoicesSheet.tsx:39` |
| О138 | Обвести по фото | usePlanSource | `modules/gutters/draw/PlanSource.tsx:42` |
| О139 | (заголовок меняется) | SameSheet | `modules/gutters/draw/SameSheet.tsx:34` |
| О140 | По какому адресу? | NewScreen | `modules/gutters/list/NewScreen.tsx:109` |
| О141 | (заголовок меняется) | GutterPricesScreen | `modules/gutters/prices/PricesScreen.tsx:305` |
| О142 | (заголовок меняется) | SupplierGroups | `modules/gutters/prices/SupplierGroups.tsx:161` |
| О143 | (заголовок меняется) | TransitionSheet | `modules/gutters/prices/TransitionSheet.tsx:55` |
| О144 | (заголовок меняется) | HangersSettingsPage | `modules/gutters/settings/HangersPage.tsx:62` |
| О145 | (заголовок меняется) | MoreSettingsPage | `modules/gutters/settings/MorePage.tsx:71` |
| О146 | (заголовок меняется) | OfferSheet | `modules/gutters/settings/useGutterSettings.tsx:202` |
| О147 | Удалить замер? | DeleteMeasurementSheet | `modules/gutters/view/DeleteMeasurementSheet.tsx:27` |
| О148 | Документы бригады | MeasurementView | `modules/gutters/view/ViewScreen.tsx:747` |
| О149 | Компания «{company}» закрыта владельцем | ClosedCompanyNotice | `nav/ClosedCompanyNotice.tsx:44` |
| О150 | Быстрые действия | FabSheet | `nav/Fab.tsx:79` |
| О151 | Как вас зовут? | NameAsk | `nav/NameAsk.tsx:52` |
| О152 | (заголовок меняется) | Drawer | `nav/NavMenu.tsx:130` |
| О153 | Вас убрали из компании | RemovedCompanyNotice | `nav/RemovedCompanyNotice.tsx:52` |

## Меню (19)

| № | Заголовок | Компонент | Где в коде |
|---|---|---|---|
| М1 | Отложить до | Triage | `app/(tabs)/triage.tsx:219` |
| М2 | (заголовок меняется) | PurchaseOrderScreen | `app/purchase-order/[id].tsx:675` |
| М3 | Действия со сметой | EstimateCardBody | `features/EstimateCard.tsx:237` |
| М4 | (заголовок меняется) | NotesBlock | `features/NotesBlock.tsx:97` |
| М5 | (заголовок меняется) | useNoteActions | `features/NotesBlock.tsx:131` |
| М6 | (заголовок меняется) | ClientDetails | `features/client/ClientSections.tsx:901` |
| М7 | (заголовок меняется) | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:2321` |
| М8 | (заголовок меняется) | LineRowView | `features/estimate/LineRow.tsx:408` |
| М9 | (заголовок меняется) | LineRowView | `features/estimate/LineRow.tsx:561` |
| М10 | Вариант «{name}» | OptionsCard | `features/estimate/OptionsCard.tsx:168` |
| М11 | (заголовок меняется) | SectionHeaderView | `features/estimate/SectionHeader.tsx:112` |
| М12 | (заголовок меняется) | LooseHeader | `features/estimate/SectionHeader.tsx:159` |
| М13 | (заголовок меняется) | ObjectFold | `features/objectFold/ObjectFold.tsx:91` |
| М14 | (заголовок меняется) | PayWaysEditor | `features/payments/PayWaysEditor.tsx:134` |
| М15 | (заголовок меняется) | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:3753` |
| М16 | (заголовок меняется) | UnitPick | `modules/gutters/draw/LengthBody.tsx:75` |
| М17 | Замеры | MeasurementsScreen | `modules/gutters/list/MeasurementsScreen.tsx:235` |
| М18 | (заголовок меняется) | CardHead | `modules/gutters/view/CardHead.tsx:222` |
| М19 | (заголовок меняется) | CardHead | `modules/gutters/view/CardHead.tsx:232` |

## Вопросы (22)

| № | Заголовок | Компонент | Где в коде |
|---|---|---|---|
| В1 | Удалить лиды: {n}? | LeadsList | `app/(tabs)/leads.tsx:210` |
| В2 | Применить наценку {pct}? | CompanySection | `app/company/[section].tsx:140` |
| В3 | Отключить модуль «{name}»? | CompanyModulePage | `app/company/modules/[key].tsx:48` |
| В4 | Завершить, не согласовав изменения заказа? | JobScreen | `app/job/[id].tsx:293` |
| В5 | Пришло больше, чем заказано / Принять / Отмена | PurchaseOrderScreen | `app/purchase-order/[id].tsx:434` |
| В6 | Создать новую ссылку вместо …{tail}? | ThumbtackScreen | `features/ThumbtackScreen.tsx:197` |
| В7 | В архив | ClientObject | `features/client/ClientCard.tsx:180` |
| В8 | Отменить изменения? / Правки к подписанной смете удалятся с телефона. / Назад / Сбросить правки | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1464` |
| В9 | Отменить изменения? | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1472` |
| В10 | Вернуть как было при открытии? / Всё, что изменили с открытия сметы, уйдёт. | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1488` |
| В11 | Удалить смету? / Она уже сохранена и уйдёт в Корзину. Оттуда её можно вернуть. | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1517` |
| В12 | Сохранить изменения? | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1547` |
| В13 | Смета уже подписана / Правки в неё не сохранить. Можно сделать новую смету с ними. / Сделать копию с правками / Оставить черновик | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1580` |
| В14 | Смета удалена / Её удалили на другом устройстве. Правки остались на телефоне. / Сделать новую смету с правками / Сбросить правки / Назад | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1585` |
| В15 | Клиент уже подписал / Сохранить и снять подпись / Сделать копию с правками / Назад | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1613` |
| В16 | Сохранить смету в минус? | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1644` |
| В17 | Смета уже подписана / Клиент уже подписал | EstimateBuilder | `features/estimate/EstimateBuilder.tsx:1968` |
| В18 | Аннулировать счёт | useVoidInvoice | `features/invoice/VoidInvoice.tsx:59` |
| В19 | Привязать лид к клиенту {name}? | useRefusedConfirm | `features/lead/useLeadMatch.tsx:31` |
| В20 | Удалить «{name}»? | PayWaysEditor | `features/payments/PayWaysEditor.tsx:69` |
| В21 | Сохранить изменения? | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:1510` |
| В22 | Сохранить изменения? | DrawCanvas | `modules/gutters/draw/DrawScreen.tsx:1656` |

«⋯» и «＋» на карточках рисует общий компонент шапки, поэтому в списке меню их нет: состав — в `facts/<карточка>.md`. Витрина дизайн-системы не входит.
