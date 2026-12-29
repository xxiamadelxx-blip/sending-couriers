# Steady Income — AGENTS

## Старт (обязательно)
1. Проверьте репозиторий, актуальную рабочую ветку, HEAD, WIP и назначение задачи. Не заменяйте чужой WIP, не меняйте main и не сливайте PR автоматически.
2. Прочитайте [текущий контекст](docs/context.md) и [этапы / критерии](docs/milestones.md); сначала сверяйте git diff и изменённые файлы. Исторический PASS относится к своему SHA.
3. Откройте только нужный раздел [карты документации](docs/README.md) и применимые [подробные правила проекта](docs/agent-rules.md). Сохраняйте все обязательные предметные стандарты. Архивы и большие QA-журналы — только для проверки конкретного факта.

## Неприкосновенные требования
Активная рабочая ветка `codex/steady-income-alpha2`, main — выпуск через существующую защищённую процедуру. [Project context](docs/PROJECT_CONTEXT.md), [domain map](docs/DOCUMENTATION_MAP.md), [bounded workflow](docs/ENGINEERING_WORKFLOW.md).
- Детерминированные локальные финансовые расчёты; неизвестное остаётся неизвестным. Деньги/часы/online/slot/рабочая экспозиция/заказы раздельны. Forecast count engine общий для Worker и WebView; проверенные eligibility, immutable forecasts и реальные данные. Не выдумывать заказы или точность. Home Fact/Constructor симулирует в памяти без записи.
- Сохранять user facts, JSON/SQLite storage, стабильные IDs, migrations, backup/export, settings. OCR/MediaProjection только по consent и saved slot, не захватывать lock screen, manual stop не возобновлять молча. Не менять финансовый смысл без подтверждения.
- UI — утверждённый Shift Control, [owner feedback](design/juice/OWNER_FEEDBACK_2026-12-05.md); использовать [.agents design skill](.agents/skills/steady-income-design/SKILL.md) и [UI audit](.agents/skills/ui-quality-audit/SKILL.md). Не выдавать synthetic/emulator за owner handset или visual approval.
- Не менять applicationId/signing identity. Release только protected default branch/tag и оригинальный signer по [signing runbook](signing/README.md) и [workflow](.github/workflows/android-release.yml). Никогда не загружать/выводить/восстанавливать private signing archive в рабочий checkout, не генерировать replacement key, не публиковать unsigned/QA APK. Local check не доказывает protected signer. Подробные исходные обязательства (включая закреплённый сертификат) в [agent-rules](docs/agent-rules.md).


## Работа и поддержание контекста
AUDIT → PLAN → IMPLEMENT → TEST → CRITIC → FIX → VERIFY. Делайте минимальные связанные изменения, независимо проверяйте инварианты и реальные сценарии; не ослабляйте тесты. Фиксируйте SHA, команды, наблюдавшиеся результаты, NOT RUN/BLOCKED и следующий шаг. Не выдавайте setup, эмулятор или старый отчёт за новую приёмку. При локальном блокере берите независимую разрешённую задачу; не зацикливайтесь. Не запускайте платные API, дополнительные LLM, Codex или агентов без разрешения владельца; документационный PR не разрешает выпуск/слияние.

В том же коммите обновляйте **единственный** актуальный контекст, критерии этапа при изменении статуса, архитектуру/API при изменении контракта, deploy при изменении инфраструктуры, testing/security/known-issues по затронутому риску, ADR при утверждённом решении. Не копируйте статус в README, историю и другие файлы. Пользовательские уточнения фиксируйте в owning spec. Проверяйте Markdown-ссылки и отсутствие секретов перед PR. Архивируйте устаревшие снимки без удаления доказательств, с датой и SHA; держите startup компактным. Не меняйте критерии этапов самовольно.

Проверка активной навигации: `python3 tools/check_docs_contract.py`. Не заменяет продуктовые проверки.
