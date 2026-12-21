# DIM0 · Проверка доступности Safari на MacBook

**Статус: не проверено в Safari.** На Mac с macOS 26.4.1 команда `/usr/bin/safaridriver --version` вернула `Included with Safari 26.4 (21624.1.16.11.4)`. Драйвер установлен, но его наличие не означает разрешения на управление браузером.

Проверка только чтением: `defaults read com.apple.Safari IncludeDevelopMenu` вернула `1`; для `AllowRemoteAutomation` получено `The domain/default pair … does not exist`. Разрешение на remote automation таким способом не подтвердилось. Это не доказательство, что настройка выключена: проверенный ключ отсутствует, настройки через интерфейс не открывали. По [инструкции Apple](https://developer.apple.com/documentation/safari-developer-tools/macos-enabling-webdriver) доступ включается отдельным флажком **Allow remote automation**; меню Develop само по себе её не заменяет.

Ни `safaridriver --enable`, ни сессию WebDriver не запускали; настройки и профили не меняли, браузерные окна не открывали. Smoke, работа Better Auth с тестовым passkey и синхронизация Jazz в Safari ещё не проверены. Результат Chromium или Playwright WebKit не заменяет прогон настоящего Safari.

Если Safari нужен в пилоте, владелец подтверждает уже включённый доступ или осознанно включает его. Затем в изолированном окне WebDriver на localhost проверить сначала запуск и переход Board → Страница; отдельно, с синтетическими аккаунтами и поддерживаемым тестовым входом, проверить Applet, подтверждённое обновление и отзыв роли. Не использовать личные passkey и профили.

Ревизия, на которой выполнена проверка окружения: `8f1547731f810050b707b5bf35ab38c94c8619d5`.
