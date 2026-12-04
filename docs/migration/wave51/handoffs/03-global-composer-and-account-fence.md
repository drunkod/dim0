# Wave 51 global-composer-and-account-fence
Issue https://github.com/drunkod/dim0/issues/117
Pinned base https://github.com/drunkod/dim0/commit/5890fca94259348511c9dbd236847985a7d9499a
References:
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/webui/src/features/agent/jazz/jazz-model-config.ts
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/webui/src/features/agent/components/chat/tool-confirm-dialog.tsx
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/webui/src/features/agent/engine/tool-confirm-store.ts

Attach board select from verified account directory, explicit URL selection, remove on demand. New conversation carries current explicit attachment, switching other conversation clears search. Enable URL fetch using existing account preference and verified capability. Use original ToolConfirmDialog, only cancel owned pending request on unmount. Mount/account fence for every provider/write/paint; verified identity change clears route, drafts/settings/transcript. No automatic replay of inference after account switch. Keep original message primitives and tool traces.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
webui/src/features/agent/jazz/jazz-global-chat-screen.tsx 129dc7b923c1faf02ec9d154875de005bd230f0f6e7af4aba5fc0aeb42ef4c8f
webui/src/i18n/locales/ru.json 5ef4b210b9bbe1cb58038afbac0d72a3bb15f9e024f9a054413e354409d66aca

/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx" "output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx" "output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx"
/bin/mkdir -p "output/webui/src/i18n/locales"
/bin/cp "expected/webui/src/i18n/locales/ru.json" "output/webui/src/i18n/locales/ru.json"
/usr/bin/cmp "expected/webui/src/i18n/locales/ru.json" "output/webui/src/i18n/locales/ru.json"
/usr/bin/shasum -a 256 "output/webui/src/i18n/locales/ru.json"
