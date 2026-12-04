# Wave 79 / 07-shared-fixture-accounting
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/119, https://github.com/drunkod/dim0/issues/120, https://github.com/drunkod/dim0/issues/124
Pinned local baseline 7a81bb12cf843f8e5374204288af482909464dd1.
Specification: docs/migration/wave79/contract.md. Precedent: docs/migration/wave78/contract.md, acceptance.md; docs/migration/wave77/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L90; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L409.
Reuse exact Wave77 meter instance/ledger across synthetic route calls. Test-only createFixtureServiceMeter receives explicit verified scope, canonical optional runId, service and trusted resolved lane, plus service eligibility callback; reject before any ledger access or dispatch if not authorized/configured. Managed model always charges regardless of BYOK lane claim; only trusted resolved external BYOK relay and keyless search bypass managed quota. Keyless is search-only. No header-based bypass or provider execution idempotency; count callbacks separately. Reuse Wave78 actual managed model route/metered port in test, compare calls with synthetic web/code/parser boundaries sharing same database; standalone absent header charges per call, tool-first and model-first work, scopes isolated. Separate browser worker takes only synthetic run/service/scope metadata, no prompt/code/PDF/credential/network.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-service-run-accounting.test.mjs output/integrations/patchboard/apps/server/test/assistant-service-run-accounting.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-service-run-accounting.test.mjs output/integrations/patchboard/apps/server/test/assistant-service-run-accounting.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-service-run-accounting.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave79-service-meter-worker.mjs output/integrations/patchboard/apps/server/test/helpers/wave79-service-meter-worker.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave79-service-meter-worker.mjs output/integrations/patchboard/apps/server/test/helpers/wave79-service-meter-worker.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave79-service-meter-worker.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave79-service-meter.ts output/integrations/patchboard/apps/server/test/helpers/wave79-service-meter.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave79-service-meter.ts output/integrations/patchboard/apps/server/test/helpers/wave79-service-meter.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave79-service-meter.ts
