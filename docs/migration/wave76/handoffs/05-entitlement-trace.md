# Wave 76 / 05-entitlement-trace
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Record the exact original rules and the provisional synthetic decision table. Distinguish original behavior, known no-provider short circuit, and stricter proposed auto fallback. Do not approve or bind a production metering/entitlement implementation. Cite actual source and prior issue/acceptance evidence.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/docs/migration/wave76
/bin/cp expected/docs/migration/wave76/contract.md output/docs/migration/wave76/contract.md
/usr/bin/cmp expected/docs/migration/wave76/contract.md output/docs/migration/wave76/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave76/contract.md
