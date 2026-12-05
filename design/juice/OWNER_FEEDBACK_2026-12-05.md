# SHIFT CONTROL design feedback — 2026-12-05

This note records the owner's direction for the next **Home screen design preview**. It is not approval to change the application UI. Keep app source unchanged until the owner approves a specific design.

## Changes requested for the next Home preview

1. Rework the bottom navigation panel in the Home mockup, but keep it visible. Preserve the existing destinations and order — “Главная”, “Период”, central “+”, “Прогноз”, “Настройки” — while refining its visual treatment using the supplied Period screenshot as a reference.
2. Keep the “Сверх нормы” label and excess-order count, but remove the orange treatment from its icon. Use a quiet neutral icon color.
3. Remove the Home header row that shows the selected period/date range (for example, `27 нояб. — 10 дек. 2026`). This applies to the Home mockup; retain the dedicated Period screen and its date-range controls.

Do not treat the first generated preview's navigation or period row as approved. Do not remove the bottom navigation, the “Сверх нормы” status, or its count.

## Owner-supplied screen references

The owner supplied five dark-theme app screenshots in chat: **Settings**, **Forecast**, **Add Slot**, **Period**, and **Home**. Use them as the source for the existing visual language and screen content when making the next variations. The images are attached to the original chat message; this repository note records their content and intended use.

- **Settings:** dark graphite cards with thin borders, coral save button, dark selectors, tariff and target-tempo fields, expandable conditions, theme and sound/vibration controls. A back/title header replaces bottom navigation.
- **Forecast:** back/title header; compact active-hours and full-slot sliders with minus/plus buttons; order forecast and range; video-import details and period facts below. Keep slider controls visually modest.
- **Add Slot:** back/cancel header; separate cards for date/slot, hours/orders, and money fields. Unknown values stay visibly unknown; do not infer missing amounts.
- **Period:** date-range selector with previous/next controls and a scrollable daily statement list. Its bottom navigation is a visual reference for the Home panel to be refined, not removed.
- **Home:** compact tempo and target card, worked hours/orders, excess-order status, slot-duration control, income totals and payout-condition cards. Preserve the coral/orange and warm-yellow accents while keeping the main content compact and legible.

## Preview status

The three previews from Juice run `47575875734` remain exploratory. They are saved in the run artifact and local workspace; no generated design has been integrated into the app. Before another generation, update [`SHIFT_CONTROL_HOME_BRIEF.md`](SHIFT_CONTROL_HOME_BRIEF.md) to apply the three requested changes and incorporate the supplied screen references, then run the isolated Juice workflow.
