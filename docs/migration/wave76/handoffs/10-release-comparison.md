# Wave 76 / 10-release-comparison
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/134
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Record current verified read-only comparison. Preserve separate migration correction and earlier local evidence; no remote modifications. The integrator will append actual test results only after observing them.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/docs/migration/wave76
/bin/cp expected/docs/migration/wave76/release-comparison.md output/docs/migration/wave76/release-comparison.md
/usr/bin/cmp expected/docs/migration/wave76/release-comparison.md output/docs/migration/wave76/release-comparison.md
/usr/bin/shasum -a 256 output/docs/migration/wave76/release-comparison.md
