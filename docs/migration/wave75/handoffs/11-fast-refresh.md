# Wave 75 / 11-fast-refresh
Issue https://github.com/drunkod/dim0/issues/118
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
Correct targeted ESLint react-refresh/only-export-components. Split the exact existing hook into a .ts module and leave only the component in the TSX module; change the three importing files. No changes to hook logic, behavior, route, server or integration inputs. Copy exactly.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx output/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx output/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/use-jazz-managed-models.ts output/webui/src/features/agent/jazz/use-jazz-managed-models.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/use-jazz-managed-models.ts output/webui/src/features/agent/jazz/use-jazz-managed-models.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/use-jazz-managed-models.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/newsletter-board-actions.tsx output/webui/src/features/newsfeed/components/newsletter-board-actions.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/newsletter-board-actions.tsx output/webui/src/features/newsfeed/components/newsletter-board-actions.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/newsletter-board-actions.tsx
