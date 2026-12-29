# Сборка и защищённый выпуск

`npm ci`, `npm test`, `python3 -m unittest discover -s tests -v`, `npm run test:ui` — локальные проверки; `npm run dev` — browser preview. [build.py](../build.py) и [app/build.gradle](../app/build.gradle) описывают Android tooling, [UI audit workflow](../.github/workflows/ui-audit.yml). Использовать exact version, Android SDK/Gradle и сверять установленную версию отдельно. [VERIFICATION](../VERIFICATION.md).

Production Android release только [android-release.yml](../.github/workflows/android-release.yml) на protected default branch/tag, оригинальный signer и проверенный in-place upgrade по [signing runbook](../signing/README.md). Не извлекать секрет в рабочую папку, не создавать другой signer, не публиковать unsigned/QA-signed. Данный audit PR не меняет release workflow/tag/версию и не является релизом.
