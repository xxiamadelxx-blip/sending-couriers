---
name: steady-income-design
description: Apply the Steady Income finance and capture interaction checks alongside ui-quality-audit when changing the Android WebView or its native controls.
---

# Steady Income interaction profile

Follow [project rules](../../../AGENTS.md), the [engineering workflow](../../../docs/ENGINEERING_WORKFLOW.md) and [ui-quality-audit](../ui-quality-audit/SKILL.md). Use the relevant checks below on the actual route. Record a reproducible failure before editing, add a regression, repair the cause, then compare the same actions, geometry and screenshots. Keep synthetic fixtures isolated. Never upload user exports, receipts, private order IDs or signing material.

## Source and scope

Adapted locally from [Emil Kowalski’s skills at 82d613b](https://github.com/emilkowalski/skills/tree/82d613b20ae1ef6e8c1951232d8f8edabf784f95/skills) under [MIT](LICENSE). Reviewed the ten named SKILL.md files, the two layout/data catalogs and motion standards. This profile requires no installer, new UI library, telemetry, browser extension or remote runtime. Upstream prompts, cross-skill calls, framework examples, desktop defaults and third-party scripts do not govern this project. Recheck changes before adopting a later revision.

## Research and reproduction

1. **ui-research**. Start from the approved screen and its actual actions. When a finance decision needs comparison, capture evidence and distinguish source inspection from measured behavior. Public HTML of the [Investor.gov calculator](https://www.investor.gov/financial-tools-calculators/calculators/compound-interest-calculator) separates initial capital from contributions. The [salary calculator](https://www.calculator.net/salary-calculator.html) labels comparable adjusted and unadjusted amounts for the same period. Apply these principles to the period total and zero-based additions. Keep assumptions near the estimate. No external formula or template is required.
2. **emil-design-eng**. Keep the approved SHIFT CONTROL surfaces, icons, five actions and number formatting. Compare actual and simulated income on the same basis. Show the signed difference with a text label, separate pending payout from income, and identify conditional rewards. A color change alone cannot carry the meaning.
3. **break-ui**. Exercise 0, missing amount, negative difference, a seven-digit sum, a long Russian label, the smallest valid step and values on both sides of each applicable premium threshold. Check a paid period, unknown future rewards, reset, change of period, and a new fact arriving during simulation. Compare persisted entries, payouts, forecasts and reports before and after. For capture, preserve leading zeros and punctuation from confirmed examples and reject ambiguous amounts or phone numbers.

## Interaction and motion

4. **mobile-native**. Check 320/360/393/412/480 CSS px and both themes. Measure 48 CSS px targets in Chromium and 48 dp on Android separately. Check keyboard, system Back, navigation insets, font scale, accessible names and focus. Keep an estimate readable above the bottom bar after scrolling.
5. **gestures**. Drag the slot control to minimum, midpoint and maximum, reverse direction, release outside and scroll vertically over it. Verify the last accepted step, keyboard arrows and ± buttons yield identical calculations. Keep direct manipulation immediate.
6. **interrupt-ui**. During movement switch modes, cancel the pointer or lose capture, then restart. Repeat reset and Back rapidly. Verify no queued write, stale estimate, double increment or click through a closed dialog. Financial state must never depend on an animation finishing.
7. **fix-layout-shift**. Record bounding boxes and focus before and after crossing 9→10 orders, changing the sign or replacing an unknown value. Check for wrapping and clipped currency symbols. Keep input nodes stable, use tabular figures and let long labels wrap. Check actual tap coordinates as user-triggered movement can escape layout-shift metrics.
8. **animation-performance**. When dragging stutters, trace input, calculation, layout and paint separately. Avoid rebuilding the whole page per pointer move or interleaving geometry reads with writes. Limit visual transitions to specific properties such as opacity or transform. Measure on the target device before claiming frame performance.
9. **review-animations**. Inspect normal and reduced-motion behavior. Frequently edited amounts and controls should reflect accepted input immediately. Check reversal mid-transition and ensure focus feedback survives reduced motion.
10. **learn-taste**. Preserve [owner-confirmed constructor decisions](../../../docs/acceptance/RHYTHM_CONSTRUCTOR_1.7.53.md) including additions starting at zero, simulation isolation and orange calendar/goal accents. Record new confirmed decisions once in the owning specification with a regression where possible. Keep unapproved redesign ideas out of standards.

Use the existing constructor, slot and pointer unit tests plus Playwright and Axe on the real assets. Record browser and Android results separately, including untested states. Review the diff and rerun affected checks after repairs.
