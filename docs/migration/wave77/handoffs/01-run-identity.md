# Wave 77 / 01-run-identity
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Pin UUIDv4 lowercase X-Run-Id as correlation only. Missing header is legacy one-call/one-unit; reject malformed header only after existing trusted identity, method, origin and unbound checks. Keep unbound 503 and body unread. Extend injected port with optional fourth argument. No provider/ledger bound in production, no identity inferred from header, no auth or permission changes.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs output/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs output/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs
