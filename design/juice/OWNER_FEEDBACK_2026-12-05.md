# SHIFT CONTROL design feedback — 2026-12-05

This note records the owner's direction for the next **Home screen design preview**. It is not approval to change the application UI. Keep app source unchanged until the owner approves a specific design.

## Latest direction for the next Home preview

These points supersede earlier notes in this document about removing the Home period row or making the target icon neutral:

1. Keep the bottom navigation panel and refine it. Preserve its existing destinations and order — “Главная”, “Период”, central “+”, “Прогноз”, “Настройки”. Update the “Прогноз” and “Настройки” icons to match the third Juice variant.
2. Keep the period/date row below “Рабочий ритм” and show its calendar icon in orange.
3. Keep the “Сверх нормы” / “До нормы” status and order count. Color the target icon in that row orange, like the calendar icon.

Do not remove the navigation panel, the period/date row, or the status/count. The third Juice variant is in [run 47575875734](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47575875734), in `direction-03.html` and its mobile screenshot.

## Owner-supplied screen references

The owner supplied five dark-theme app screenshots in chat: **Settings**, **Forecast**, **Add Slot**, **Period**, and **Home**. Use them as the source for the existing visual language and screen content when making the next variations. The images are attached to the original chat message; this repository note records their content and intended use.

- **Settings:** dark graphite cards with thin borders, coral save button, dark selectors, tariff and target-tempo fields, expandable conditions, theme and sound/vibration controls. A back/title header replaces bottom navigation.
- **Forecast:** back/title header; compact active-hours and full-slot sliders with minus/plus buttons; order forecast and range; video-import details and period facts below. Keep slider controls visually modest.
- **Add Slot:** back/cancel header; separate cards for date/slot, hours/orders, and money fields. Unknown values stay visibly unknown; do not infer missing amounts.
- **Period:** date-range selector with previous/next controls and a scrollable daily statement list. Its bottom navigation is a visual reference for the Home panel to be refined, not removed.
- **Home:** compact tempo and target card, worked hours/orders, excess-order status, slot-duration control, income totals and payout-condition cards. Preserve the coral/orange and warm-yellow accents while keeping the main content compact and legible.

## Preview status

The three previews from Juice run `47575875734` remain exploratory. They are saved in the run artifact and local workspace; no generated design has been integrated into the app. Before another generation, update [`SHIFT_CONTROL_HOME_BRIEF.md`](SHIFT_CONTROL_HOME_BRIEF.md) to apply the latest three directions and incorporate the supplied screen references, then run the isolated Juice workflow.
