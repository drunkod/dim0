# Wave 76 / 02-unbound-proof
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/134
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Keep public HTTP status, body, headers and unread prompt unchanged. Add only a module-private WeakMap from exact response to exact Request and exact admitted AccountWorkLease object; marker is set only when port is absent AFTER route/identity/origin validation. Consume once only when all identities, method, path and status match. No marker for any configured-port outcome, missing model, catalog failure, timeout, quota, abort, or malformed request. The fourth argument is an internal trusted lease, not request data. This is not a permission setting change.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
