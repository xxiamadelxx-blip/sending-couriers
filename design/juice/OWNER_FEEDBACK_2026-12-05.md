# SHIFT CONTROL design feedback — 2026-12-05

This note records the owner's current screen design directions. On 2026-12-06 the owner authorized a draft implementation of Settings direction 3 and Forecast direction 2 for visual review. The visual review is not yet a final acceptance, and no APK is authorized by this note.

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

The three Home previews from Juice run `47575875734` remain exploratory. The app-source review draft now follows Settings direction 3 and Forecast direction 2 in composition, adapted to the existing SHIFT CONTROL palette, components and navigation. Settings uses stacked labels and values in compact date/rate/target rows, plus the expandable conditions, save/history, theme and feedback controls. Forecast follows the reference order with plan sliders, a compact estimate/range card, video-import summary, separate facts, period status and two import actions. Slider steps remain 30 minutes and exact numeric input remains available. Home retains all five navigation actions, the period/date row, and its status/count; its calendar and target icons are orange, and Forecast uses a rising graph icon. Current Settings/Forecast screenshots at 390×844 and 360×800 are in `/workspace/sending-couriers-screen-preview-v3/`; the Home screenshot is in `/workspace/sending-couriers-screen-preview/`. No APK was built; final visual approval is pending.
