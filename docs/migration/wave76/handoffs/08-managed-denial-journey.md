# Wave 76 / 08-managed-denial-journey
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Translate only typed managed 403/429 failures into localized sanitized notices, keeping existing conversation reconciliation requirements and BYOK behavior. Recheck account/guard after a failed HTTP response before exposing it. Focused tests cover error typing and delayed denied reply. Controlled browser advertises models, saves a synthetic BYOK key through existing settings, selects explicit managed, intercepts the managed request with a pre-dispatch 403 on board and 429 on unattached global, and rejects/counts any external BYOK request. The actual thread journal and Jazz board snapshot remain real disposable data. Verify global user persisted without fabricated assistant answer, no board writes, no retry/fallback. No production provider or entitlement adapter is bound.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs
