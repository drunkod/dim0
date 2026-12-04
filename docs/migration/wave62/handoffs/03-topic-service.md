# Wave 62 03-topic-service
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9791cef6a4076f82cef1c209c50873365df9a6fe
Authoritative create/list business logic. Original create PUT body uid/topic/raw_description used pipeline enrichment; this bounded metadata-only operation retains entered label and description without claiming enrichment. Strict camelCase private body uid/topic/rawDescription, exact UID preserved, account-scoped deterministic key, transactional exact retry, conflicting body refuses, stable dates, account-owned list sorted, server-only policy. Real SQLite fixture restart and two accounts with identical client ID. No model or legacy database. Original issue https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/store/subscription.py .
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/topic-subscriptions.ts output/integrations/patchboard/apps/server/src/topic-subscriptions.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/topic-subscriptions.ts output/integrations/patchboard/apps/server/src/topic-subscriptions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/topic-subscriptions.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs output/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs output/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs
