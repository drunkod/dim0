# Wave 53 exact corrective packet 13
Issue https://github.com/drunkod/dim0/issues/117
Source https://github.com/drunkod/dim0/blob/f4f57558d34b30d0154815f1808701732b6408d8/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
After rename receipt commits, immediately reflect its thread metadata/version in the originating thread view/list, before clearing pending. Preserve versioned commands, account-scoped journal, current thread and existing refresh. No changed assertions. Architect authored full exact bytes. Execute only these four commands, no other edits, builds, tests, commits or pushes.
/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx" "output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx" "output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx"
