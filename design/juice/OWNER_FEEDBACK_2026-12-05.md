# SHIFT CONTROL design feedback — 2026-12-05

## Approved implementation direction — 2026-12-07

The owner approved implementing the Settings and Forecast screen references in the existing application. This supersedes the earlier preview-only status below. Continue on the inherited `feature/offline-adaptive-forecast-1.7.48` branch, screen by screen. Preserve the canonical SHIFT CONTROL style and keep the existing bottom navigation.

## Home screen requirements

These points supersede earlier notes in this document about removing the Home period row or making the target icon neutral:

1. Keep the bottom navigation panel and refine it. Preserve its existing destinations and order — “Главная”, “Период”, central “+”, “Прогноз”, “Настройки”. Update the “Прогноз” and “Настройки” icons to match the third Juice variant.
2. Keep the period/date row below “Рабочий ритм” and show its calendar icon in orange.
3. Keep the “Сверх нормы” / “До нормы” status and order count. Color the target icon in that row orange, like the calendar icon.

Do not remove the navigation panel, the period/date row, or the status/count. The third Juice variant is in [run 47575875734](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47575875734), in `direction-03.html` and its mobile screenshot.

## Owner-supplied screen references

The owner supplied five dark-theme app screenshots in chat: **Settings**, **Forecast**, **Add Slot**, **Period**, and **Home**. Use them as the source for the existing visual language and screen content when making the next variations. The images are attached to the original chat message; this repository note records their content and intended use.

- **Settings:** dark graphite cards with thin borders, coral save button, dark selectors, tariff and target-tempo fields, expandable conditions, theme and sound/vibration controls. Use the back/title header while preserving the existing bottom navigation.
- **Forecast:** back/title header; compact active-hours and full-slot sliders with minus/plus buttons; order forecast and range; video-import details and period facts below. Keep slider controls visually modest.
- **Add Slot:** back/cancel header; separate cards for date/slot, hours/orders, and money fields. Unknown values stay visibly unknown; do not infer missing amounts.
- **Period:** date-range selector with previous/next controls and a scrollable daily statement list. Its bottom navigation is a visual reference for the Home panel to be refined, not removed.
- **Home:** compact tempo and target card, worked hours/orders, excess-order status, slot-duration control, income totals and payout-condition cards. Preserve the coral/orange and warm-yellow accents while keeping the main content compact and legible.

## Applied in the inherited branch

- Home keeps the period row and five-action bottom navigation. Its calendar and target icons use the orange accent; Forecast and Settings use their approved line icons and selected state.
- Settings adopts the approved compact tariff rows, expandable conditions, coral save action, theme selector, and feedback controls. The bottom navigation remains visible.
- Forecast adopts the approved compact 30-minute sliders, forecast/range card, import summary, period facts, norm status, and import actions. The selected slot and work durations keep their existing persistence behavior.
- “Сверх нормы” shows the actual excess order count; “До нормы” shows the remaining count.
- Add Slot and Period remain reference screens for a later, separately scoped pass; their forms and navigation are not changed here.

The mobile Chromium captures in `verification/approved-design/` use synthetic fixture values for visual review only. They are not real-history forecast evidence or Android screenshots. No APK was built for this UI/model work.

The three Juice previews from run `47575875734` remain design references; this approved implementation uses the existing app code and does not depend on another Juice generation.
