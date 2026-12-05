# Wave 78 / 07-structured-admission
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline ce797239f2b2229bf50c45948fcfe24713b605d0.
Specification: docs/migration/wave78/contract.md. Precedent: docs/migration/wave77/contract.md, acceptance.md; docs/migration/wave76/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162. Read-only issue context: #118 managed/BYOK parity and #134 exact durable lifecycle.
Split only the explicitly injected fixture port into prompt-free admitRun(scope,runId,signal), returning discriminated admitted/quota_refused(window)/unavailable after durable charge. Keep meter implementation and sequential increments untouched. Complete only via route after admitted result; no extra metering, provider callback remains separate. No runtime production binding. Existing Wave77 tests must continue passing.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts output/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts output/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts
