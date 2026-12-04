# Wave 55 02-global-turn-and-ui
Issue: https://github.com/drunkod/dim0/issues/117
Pinned baseline: https://github.com/drunkod/dim0/tree/ea25d9246a8b974e9842b752ff5875ccc4d137ab
Prior acceptance: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/docs/migration/wave54/acceptance.md
Original submit: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/hooks/use-submit-prompt.ts
Shared tools: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/webui/src/features/agent/jazz/board-tools.ts
Read role from current member directory, then snapshot, freeze thread and board. Guard checks identity, membership and expected current thread version and attachment ID before and after each shared tool. Version tracks our own successful transcript receipt. No new server permission or storage. Existing off-board fetch consent and normal no-attachment path unchanged. Replace obsolete read-only context label with current permission label in EN/RU. Historical transcript remains private and may contain past results; detaching removes new board tools and live context, not history. A request already dispatched is governed by existing server role and version checks, not a cross-resource atomic attachment lease.
The complete replacement files are authored by the architect. Execute only the following literal commands and stop. No independent editing, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.ts output/webui/src/features/agent/jazz/jazz-global-turn.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.ts output/webui/src/features/agent/jazz/jazz-global-turn.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
