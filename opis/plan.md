# План участков (339 = 45 + 94 + 200)

| Участок | Мест | Файлы |
|---|---|---|
| 0 проверки | 1 | `test/layoutWhitelist` |
| 1 общие детали | 5 | `ui/controls.tsx` (вторые кнопки, главная 44), `ui/surfaces.tsx`, `ui/dateField.tsx`, `ui/filterBar.tsx`, `UpdateBar.tsx` |
| 2 меню и «＋» | 9 | `nav/NavMenu.tsx`, `nav/Fab.tsx`, `nav/SideNav.tsx`, `nav/SearchEntry.tsx`, `nav/` |
| 3 команда | 8 | `team.tsx`, `showcase/Haptics.tsx` |
| 4 компания: разделы | 12 | `company/[section].tsx` |
| 5 чек-лист | 8 | `company/checklist/[id].tsx` |
| 6 чек-листы и приём | 9 | `company/checklists.tsx`, `company/intake.tsx` |
| 7 компания: остальное | 9 | `company/schedule.tsx`, `company/index.tsx`, `company/leads.tsx`, `company/modules.tsx`, `company/payments.tsx` |
| 8 настройки | 9 | `settings/index.tsx`, `settings/profile.tsx`, `settings/delete-account.tsx`, `settings/design-system/index.tsx`, `settings/design-system/[section].tsx` |
| 9 вход | 10 | `auth/company.tsx`, `auth/invite.tsx`, `auth/sign-in.tsx`, `auth/terms.tsx` |
| 10 направление и согласие | 7 | `auth/trade.tsx`, `LegalAgree.tsx`, `legal/[doc].tsx` |
| 11 закупки | 10 | `purchase-order/[id].tsx`, `purchase-orders/index.tsx`, `suppliers/[id].tsx` |
| 12 импорт и файлы | 9 | `client/import.tsx`, `client/imports.tsx`, `client/files/[id].tsx`, `client/ClientDuplicates.tsx` |
| 13 звонок и письмо | 8 | `comms/CallSheet.tsx`, `comms/MessageSheet.tsx` |
| 14 лиды, переписка, «Ещё» | 9 | `lead/LeadCard.tsx`, `lead/LeadParts.tsx`, `lead/LeadSheets.tsx`, `lead/SourcePicker.tsx`, `(tabs)/messages.tsx`, `messages/[key].tsx`, `(tabs)/triage.tsx`, `(tabs)/more.tsx` |
| 15 каталог | 8 | `catalog/[id].tsx`, `catalog/index.tsx`, `ServiceCategoryPicker.tsx`, `QuickPriceSheet.tsx` |
| 16 работы и выезд | 9 | `jobs.tsx`, `job/[id].tsx`, `job/new.tsx`, `job/schedule.tsx`, `visit/[id].tsx`, `VisitForm.tsx`, `VisitChecklist.tsx`, `JobLinesBlock.tsx` |
| 17 календарь и деньги | 10 | `(tabs)/plan.tsx`, `PlanParts.tsx`, `notifications.tsx`, `money.tsx`, `figures/[metric].tsx`, `reports/index.tsx`, `reports/[id].tsx`, `expense/new.tsx` |
| 18 объект, оплата, пуши | 10 | `property/[id].tsx`, `client/PropertySections.tsx`, `listCards.tsx`, `payments/AdvancesBlock.tsx`, `invoice/VoidInvoice.tsx`, `payments/PaySheet.tsx`, `payments/RefundSheet.tsx`, `StripeCheckout.tsx`, `PushSettings.tsx` |
| 19 фото и помощь | 7 | `PhotoStrip.tsx`, `help.tsx` |
| 20 страницы клиента | 4 | `p/[token].tsx`, `f/[token].tsx` |
| 21 удалить старую карточку | 4 | `ui/listCard.tsx` |
| С1 смета: редактор | 8 | `estimate/EstimateBuilder.tsx`, `estimate/new.tsx`, `estimatePickers.tsx`, `estimate/templates.tsx`, `estimate/signature.tsx` |
| С2 смета: карточка и отправка | 9 | `EstimateCard.tsx`, `EstimateView.tsx`, `estimate/send/SendSheet.tsx`, `estimate/sign/CountersignCard.tsx` |
| Г1 чертёж и замер | 8 | `gutters/`, `gutters/draw/DrawScreen.tsx`, `gutters/draw/InputWindow.tsx`, `gutters/list/MeasurementsScreen.tsx`, `gutters/view/CardHead.tsx` |