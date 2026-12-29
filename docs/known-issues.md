# Технический долг и дефекты

[CURRENT_DEFECTS](CURRENT_DEFECTS.md) — единая подробная таблица; [PROJECT_CONTEXT](PROJECT_CONTEXT.md) — рабочее состояние, [milestone gates](../MILESTONES.md). Не дублировать статусы. GitHub #2 Android/рефакторинг, #3 UI и #11 opt-in Sheets sync остаются открытыми; draft PR #19 historical deep cleanup, scope/unique diff нужно проверить до закрытия. 3 пары одинаковых blobs — Android launcher round/normal и исторические QA доказательства; ссылки различаются, не удалять. Сохранены три tracked QA APK; это исторические артефакты, не релизы, перемещение требует проверки потребителей. Оригинальная подпись, device QA, OCR ambiguity, forecast real-history accuracy остаются separate gates. [Testing](testing.md).

- **P2 QA dependency review:** 6 moderate npm advisories, including bundled driver dependencies. [Security](security.md) records exact advisories and rejected broad upgrade; targeted compatible update remains open. No runtime exposure claimed.
