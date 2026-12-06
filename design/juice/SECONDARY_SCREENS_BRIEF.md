# SHIFT CONTROL — secondary screens design set

This document originally specified standalone Juice exploration only. On 2026-12-06 the owner authorized adapting Settings direction 3 and Forecast direction 2 into the app's existing screens, while retaining SHIFT CONTROL styling and all existing navigation and behavior. The current implementation draft and review status are tracked in `OWNER_FEEDBACK_2026-12-05.md`, `../../docs/PROJECT_CONTEXT.md`, and `../../MILESTONES.md`.

Generate three distinct visual directions for the existing Russian courier app **SHIFT CONTROL**. Each direction must be a standalone HTML prototype containing the four mobile screens below as separate 390 × 844 px canvases, stacked vertically in the document. Mark each canvas with `data-screen="settings"`, `data-screen="forecast"`, `data-screen="add-slot"`, or `data-screen="period"` so Playwright can capture each screen independently. Keep each canvas responsive to 360 px width. Do not make a landing page or promotional website.

These designs are previews only; do not modify or reproduce the app's business logic. Preserve current screen purposes, labels, fields, actions, and navigation patterns. Use only synthetic sample values. Keep missing amounts explicitly “Не указано”; do not invent customer details or real account history.

## Shared visual language

- Night theme with a near-black graphite background, slightly lighter slate cards, thin low-contrast borders, readable warm-white text, restrained coral-orange and warm-yellow accents.
- Match the dense but calm instrumentation style in the supplied screenshots. Use consistent card radii, field heights, dividers, and compact labels. Keep touch targets comfortable without making sliders or numeric controls oversized.
- Avoid thick orange outlines, decorative dashboard frames, oversized numbers, added sections, or new navigation.
- Use simple, consistent line icons. Do not use emoji or remote assets.
- The screens were supplied as image references in chat. Their hierarchy and contents are described below; do not reproduce personal earnings or dates from them.

## Screen 1 — Settings (`data-screen="settings"`)

Use a compact header with back button, “Настройки” and theme icon. Show separate cards for:

- **Тариф:** effective date selector; hourly rate field in ₽/час; target pace field in заказа/ч; expandable “Остальные условия”; coral “Сохранить условия” button; “История условий” disclosure.
- **Тема интерфейса:** a dark dropdown showing “Ночная”.
- **Отклик:** sound and vibration switches plus “Проверить отклик”.
- A subtle app-version label at the bottom.

Keep helper text small but readable and preserve the strong save action without turning the whole card orange.

## Screen 2 — Forecast (`data-screen="forecast"`)

Use a back/title header “Прогноз” and a quiet line describing the estimate date. The settings card contains “План смены”, an “Активные часы” slider and a “Полный слот” slider. Each slider has a small minus button, compact orange track/thumb, value in hours, and plus button; do not add orange frames. Explain briefly that active time is work and the full slot includes idle time.

Follow with a result card: “Прогноз заказов”, forecast value, and possible range. Add a separate video-import summary card with “Детали импорта”. Below it show compact period facts (active pace and days with records), a normal/over-target period card, and the existing “Импортировать отчёт” / “Импортировать видео” actions. Keep the sections in this order and do not duplicate them as if the page had been scrolled.

## Screen 3 — Add Slot (`data-screen="add-slot"`)

Use a header with “Отмена”, “Добавить слот”, and the theme icon. Arrange the form into clear cards:

- **Дата и слот:** date selector and a secondary period hint.
- **Часы и заказы:** hours and orders inputs side by side, with concise helper text that zero orders is the default and unknown counts must be entered as known only when available.
- **Деньги слота:** paid amount; tax and park commission; tips and separate bonuses; deductions and accrual summary.

Unknown monetary entries stay “Не указано”. Use two columns for paired amount fields where width permits; stack them cleanly on narrower phones. Show each field group once.

## Screen 4 — Period (`data-screen="period"`)

Use a back/title header “Период” and theme icon. Add a range selector with previous/next controls. Below, show “Ведомость дней”, day count, and a scrollable list of daily cards. Each card should distinguish date, number of slots, hours/orders, payout amount and payout status. Keep the existing bottom navigation on this screen: “Главная”, “Период”, central “+”, “Прогноз”, “Настройки”. Refine the Forecast and Settings icons to match the third Juice Home direction from run `47575875734`; keep all labels and the central action.

## Output contract

Return valid standalone HTML for each of the three directions. Each file must contain all four labelled screen canvases in the order above. Use synthetic values only (for example: rate `420 ₽/час`, target `2,1 заказа/ч`, active time `9 ч`, and forecast `18 заказов`). Keep all calculations illustrative and do not imply that these are saved user values. Make each screen legible as a portrait mobile UI; do not integrate these files into the app.
