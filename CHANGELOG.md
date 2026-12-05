# Changes

## 1.7.42 · Постоянный индикатор сохранения
- Таймер показывает зелёную галочку и число сохранённых полных карточек до остановки захвата. Движение экрана больше не сбрасывает индикатор.
- Счётчик меняется только после подтверждения записи на диск. Повторы не добавляют заказ.

## 1.7.41 · Подтверждение захвата
- При первом успешном сохранении полного заказа зелёная галочка на таймере появляется на 1,7 секунды. Повторный кадр, неполная карточка и ошибка сохранения не показывают подтверждение.

## 1.7.40 · Live capture OCR
- При неполном чтении карточки повторно читаем увеличенные детали того же кадра без отложенной очереди. Номер проверяется даже при наличии суммы и обоих времён.
- Порог подтверждения не снижен. Если уверенные считывания противоречат друг другу, повторное чтение не заменяет исходный результат.

## 1.7.39 · Live capture
- Плавающий таймер вместо панели: перетаскивание, пауза и «Стоп» по тапу. Импорт подтверждается только в Shift Control.
- Added a saved-slot capture entry, floating session controls, local card OCR and recovery with a review step.
- Added per-slot capture provenance and conservative order deduplication while retaining existing video import.
- Added unsigned Android build and test support without provisioning a signing key. Android compilation and unit regressions passed on `26117be`. Real-device acceptance and original signing are pending.
