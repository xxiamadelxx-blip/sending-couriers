# Roadmap — next installable Shift Control update

Scope: existing `feature/live-order-capture`; no new architecture, new product, redesign or extra stages. Work available independent items while a specific gate is blocked.

| Stage | Acceptance |
|---|---|
| R0 | Reconcile local WIP and remote HEAD; authenticate release baseline; signer preflight; verify current test/build infrastructure including version-sensitive checks. |
| R1 | Real offline forecast path, persistent prospective predictions/errors, time semantics, calibration and chronological comparative validation. |
| R2 | Reliable capture/review/import, counter, card variants, manual fields, duplicate and multi-order guards; native QA and privacy. |
| R3 | Correct slider and bounded forecast explanation; approved screens preserved; actual mobile WebView QA. |
| R4 | Full coherent batch regression, exact-source Android build and original-signer APK; verify package/certificate/strict version monotonicity and real in-place update with data preservation. |
| R5 | Deliver actual verified APK and checksum, artifact reference and version ledger; record remaining independent issues without misrepresenting release readiness. |

R0 starts signer recovery immediately. R1–R3 may advance independently while signing or live-card evidence is blocked. R4/R5 must not falsely pass. Use existing signed APK identity; do not introduce new stages for every defect. Non-release redesign/refactor/exploration belongs after this update unless needed to fix a release defect.
