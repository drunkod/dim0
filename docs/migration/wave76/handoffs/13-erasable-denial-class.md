# Wave 76 / 13-erasable-denial-class
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Frontend TypeScript TS1294 requires erasableSyntaxOnly. Replace the constructor parameter property with an explicit readonly field and assignment, preserving exactly the class type, error message, name, status and all guard/notice logic. No other change.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.ts
