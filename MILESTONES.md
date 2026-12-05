# Live order capture milestones

| Stage | Status | Evidence or open gate |
| --- | --- | --- |
| Source audit | Complete | Evaluated the M7 projection prototype, existing Russian/English OCR, order parser, state bridge, forecast imports and transfer signing. |
| Saved-slot capture and review | Implemented | Android consent flow, bounded worker, overlay controls, local atomic draft, review and one WebView state commit. Existing video import remains available. |
| Unit regression | In progress | Covers sampled scene changes, strict timestamp labels, duplicates, partial data, more than 50 records and same-time distinct IDs. |
| Device and real cards | Pending | Requires real previously authorized Yandex Pro fixtures or a signed-in device, Android 14/15 consent and overlay flows, and recordings of count, time, duration, recovery, memory, battery and thermal results. |
| Original-signed update | Blocked in current environment | `--check-signing` found no original signer. An authentic signed predecessor and original signer are required before the in-place Android 35 check. |
