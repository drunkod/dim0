# Wave 51 explicit-board-attachment
Issue https://github.com/drunkod/dim0/issues/117
Pinned base https://github.com/drunkod/dim0/commit/5890fca94259348511c9dbd236847985a7d9499a
References:
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/screens/chat-screen.tsx
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/components/chat-view.tsx
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/hooks/use-submit-prompt.ts
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/webui/src/features/board/jazz/jazz-canvas-api.ts

Original ChatScreen accepts board_id, ChatBody selects attachedBoardId and passes it to InputBar/useSubmitPrompt. Restore explicit board_id as a removable read-only attachment on global route. Read only current authorized directory and shared bounded Jazz canvas page; cap 12 nodes/11k serialized note chars, clip individual text, report truncation and exclude executable source/assets. No global board tool or board mutation. The attachment is transient for the current model request, not stored/replayed as implicit context.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
webui/src/features/agent/jazz/jazz-global-attachment.ts 265f06268c5e9f55ac23ae8bb263d9d2d3b8f5e95e564b9dd50386cbbcc110e9
webui/src/routes/index.ts 17fde890b9911c32cd0a4e386f8160a83d3ef1abdcc69141a410b4e4ce5689eb

/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-global-attachment.ts" "output/webui/src/features/agent/jazz/jazz-global-attachment.ts"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-global-attachment.ts" "output/webui/src/features/agent/jazz/jazz-global-attachment.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-global-attachment.ts"
/bin/mkdir -p "output/webui/src/routes"
/bin/cp "expected/webui/src/routes/index.ts" "output/webui/src/routes/index.ts"
/usr/bin/cmp "expected/webui/src/routes/index.ts" "output/webui/src/routes/index.ts"
/usr/bin/shasum -a 256 "output/webui/src/routes/index.ts"
