# Wave 77 / 08-client-run-lifetime
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Allocate exactly one opaque UUIDv4 at createJazzManagedClient creation. Existing board/global submit and other resolver call sites already allocate fresh clients per action; retain same header throughout that instance and controlled same-client retry. No persistence, automatic retry, BYOK routing or UI changes. Extend frontend tests using actual resolveJazzModel across same-thread new submission, new board thread, global client and switched identity. Reuse Wave76 browser denial journey with added actual request header/distinct origin checks; no duplicate Mapify or restoration journey. The lack of durable browser run recovery and cross-service run correlation remains explicit.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave76-managed-denial-proof.mjs
