# Проверки и фактический аудит

Base `5da2831066c8ad4ea24a194b9ca96573dcdde149` (alpha.2); 29.12.2026. Полный shallow clone: 523 entries / 448 blobs (hashes matched), 366 UTF-8 scanned. История всех веток, бинарный анализ QA APK и submodules отдельно не проверены.

| Проверка | Результат |
|---|---|
| `npm ci --ignore-scripts` (existing lock), local cache | PASS, 248 packages; no new dependencies. |
| `CHROME_PATH=/tmp/chromium npm test` | PASS 362/362 после установки deps; первые попытки без Chromium/Axe не были зелёными. |
| `python3 -m unittest discover -s tests -v` | PASS 185/185. |
| `npm run test:ui` | Первый запуск: 6 pass, 12 launch failures (не установлен browser bin Playwright). Повтор с доступным Chromium, временным config override только executablePath/args/workers и неизменёнными тестами: PASS 18/18 (44,7 s). |
| [Exact-base CI UI 51862416163](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/51862416163) | SUCCESS code-quality и ui-audit, capture-build skipped. |
| Physical phone/capture, signer, new APK | NOT RUN; исходные gates остаются. |
| Секреты | 366 UTF-8 blobs scanned: private-key/token/credential URL signatures 0 matches; история и binaries NOT RUN. |
| Дубли/ссылки | 3 exact duplicate groups: launcher/evidence с разными ссылками, сохранены. 6 broken links: исправлены подтверждённые относительные пути и отсутствующие скрины обозначены как исторические, не подставлены вымышленные файлы. |

[VERIFICATION](../VERIFICATION.md) — предыдущие результаты, [MILESTONES](../MILESTONES.md), [deploy](deploy.md). Проверка docs: `python3 tools/check_docs_contract.py`; release, UI принятие владельцем и физический Android отдельны.
