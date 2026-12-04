# Wave53 selection-context-original-control
Issue https://github.com/drunkod/dim0/issues/81
Pinned parent e40f6f1c71776654aa847c514f3e3a3d82390e5e
Wave52 parent c970d93ba182601bd00494f6e52b3804f18197dc
References:
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/components/chat/input-settings/message-board-context.tsx
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/agent/jazz/jazz-board-assistant.tsx
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/agent/jazz/jazz-turn-context.ts
https://github.com/drunkod/dim0/blob/c970d93ba182601bd00494f6e52b3804f18197dc/docs/migration/wave52/81-attachment-context-review.md

Reuse original signed-in MessageBoardContextChoiceMenu and existing store flag. Compact control appears in floating composer when selection exists, full drawer always exposes original toggle. type button/aria-pressed/disabled and RU strings; no unrelated layout or local behavior changes. At submit capture selection only if flag enabled. Selected chip reflects flag; current board, folder, active page, ordinary inventory, explicitly configured screenshot and historical conversation remain independent. No canvas mutation.

STRICT PRINTING PRESS. Architect authored complete final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
webui/src/features/agent/components/chat/input-settings/message-board-context.tsx 76d8325c1add2b4473977d74c5b9322bf90982168e784c38501d14ba601a39a1
webui/src/features/agent/jazz/jazz-board-assistant.tsx 6b6668e8f2bebb2219ca69f037e6cd3dc20c8da66eb4dd5179951a39b7ba04d1
webui/src/i18n/locales/ru.json bc893a969d9fe6a6c6ef0db2c8d0547d2b491d481070310855dd65b9c2c929d5

/bin/mkdir -p "output/webui/src/features/agent/components/chat/input-settings"
/bin/cp "expected/webui/src/features/agent/components/chat/input-settings/message-board-context.tsx" "output/webui/src/features/agent/components/chat/input-settings/message-board-context.tsx"
/usr/bin/cmp "expected/webui/src/features/agent/components/chat/input-settings/message-board-context.tsx" "output/webui/src/features/agent/components/chat/input-settings/message-board-context.tsx"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/components/chat/input-settings/message-board-context.tsx"
/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx" "output/webui/src/features/agent/jazz/jazz-board-assistant.tsx"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx" "output/webui/src/features/agent/jazz/jazz-board-assistant.tsx"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-board-assistant.tsx"
/bin/mkdir -p "output/webui/src/i18n/locales"
/bin/cp "expected/webui/src/i18n/locales/ru.json" "output/webui/src/i18n/locales/ru.json"
/usr/bin/cmp "expected/webui/src/i18n/locales/ru.json" "output/webui/src/i18n/locales/ru.json"
/usr/bin/shasum -a 256 "output/webui/src/i18n/locales/ru.json"
