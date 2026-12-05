# Changes

## 1.7.39 · Live capture
- Плавающий таймер вместо панели: перетаскивание, пауза и «Стоп» по тапу. Импорт подтверждается только в Shift Control.
- Added a saved-slot capture entry, floating session controls, local card OCR and recovery with a review step.
- Added per-slot capture provenance and conservative order deduplication while retaining existing video import.
- Added unsigned Android build and test support without provisioning a signing key. Android compilation and unit regressions passed on `26117be`. Real-device acceptance and original signing are pending.
