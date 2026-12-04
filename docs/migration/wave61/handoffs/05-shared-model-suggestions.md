# Wave 61 05-shared-model-suggestions
Issue https://github.com/drunkod/dim0/issues/118
Pinned source https://github.com/drunkod/dim0/tree/4ee62e6d9a51b68448eb4476b25711bb435a7db8
Use one shared JazzModelIdInput with useId datalist, existing pinned catalog and byokModelForId route mapping. Preserve board/global labels, styles, disabled state, manual text, per-provider preferences and remember/forget logic. Do not claim live availability or managed/auto support. Prior comparison https://github.com/drunkod/dim0/blob/4ee62e6d/docs/migration/wave60/handoffs/09-model-settings-review.md .
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-model-id-input.tsx output/webui/src/features/agent/jazz/jazz-model-id-input.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-model-id-input.tsx output/webui/src/features/agent/jazz/jazz-model-id-input.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-model-id-input.tsx
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
