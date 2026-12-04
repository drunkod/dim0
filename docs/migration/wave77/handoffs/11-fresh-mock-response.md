# Wave 77 / 11-fresh-mock-response
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Frontend regression failed with Body is unusable: Body has already been read, because mockResolvedValue returned the same already-consumed Response object for every invocation. Use mockImplementation returning a newly constructed Response for each fetch, preserving every assertion, error, and retry test. No production/browser/integration source change.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
