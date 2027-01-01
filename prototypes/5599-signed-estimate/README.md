# Прототип «Внести изменения» в подписанную смету (#5599). Не вливать
Страница: https://claude.ai/artifact/WZbN2L5LmLXDGT7pY517wJ. Основа — `prototypes/5571-estimate`. Данные вымышленные.
- Собрать: `node build.cjs out.html` (нужен `esbuild`; путь можно дать в `ESBUILD`).
- Проверить: `node test.cjs out.html` (нужен `playwright`).
- Состояния: кнопка «Состояния» или адрес `?co=signed|edit|sent|agreed|declined|billed|paid`, `&light`, `&k=1.35`, `&bare`.
