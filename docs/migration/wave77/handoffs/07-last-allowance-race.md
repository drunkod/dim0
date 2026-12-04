# Wave 77 / 07-last-allowance-race
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Use same worker harness and real Free limit: admit nine runs sequentially in the shared minute with durable meter, then concurrent distinct tenth/eleventh runs via injected HTTP port. Exactly one success/provider callback and one 429/no callback. Persist minute count 11, day/month 10, ten accepted units, winning ID only. New process retries losing ID; 429 again, minute increments to 12, no free accepted slot. New process winner replay stays one unit; separate provider callback counted. No real quota/customer state.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-usage-last-allowance.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-last-allowance.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-usage-last-allowance.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-last-allowance.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-usage-last-allowance.test.mjs
