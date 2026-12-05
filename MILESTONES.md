# Live order capture milestones

| Stage | Status | Evidence or open gate |
| --- | --- | --- |
| Source audit | Complete | Evaluated the M7 projection prototype, existing Russian/English OCR, order parser, state bridge, forecast imports and transfer signing. |
| Saved-slot capture and review | Implemented | Android consent flow, bounded worker, overlay controls, local atomic draft, review and one WebView state commit. Existing video import remains available. |
| Unit regression | Passed | 308 JavaScript tests, 123 Python tests, Android transfer unit tests and two Chromium checks of Home and simulated bridge review. Fixtures include 55 distinct orders at the same time and duplicate reimport. |
| Unsigned Android build | Passed | [GitHub run 47571021602](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47571021602) on `26117be` built the transfer package with API 35. No signing key was generated. |
| Device and real cards | Pending | Requires real previously authorized Yandex Pro fixtures or a signed-in device, Android 14/15 consent and overlay flows, and recordings of count, time, duration, recovery, memory, battery and thermal results. |
| Original-signed update | Blocked in current environment | `--check-signing` found no original signer. An authentic signed predecessor and original signer are required before the in-place Android 35 check. |

Screens with only a continuation and no repeated order identity cannot be safely joined to an earlier card. They must be shown again with the same visible order number or remain in review. Actual overlay behavior, capture availability in Yandex Pro, OCR accuracy, a 60-minute run, and resource measurements require a device and real fixtures. Browser results do not cover those gates.
