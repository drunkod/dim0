# Wave 78 / 08-exact-quota-lease
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/134
Pinned local baseline ce797239f2b2229bf50c45948fcfe24713b605d0.
Specification: docs/migration/wave78/contract.md. Precedent: docs/migration/wave77/contract.md, acceptance.md; docs/migration/wave76/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162. Read-only issue context: #118 managed/BYOK parity and #134 exact durable lifecycle.
Add optional trusted internal prompt-free admission stage and discriminated outcome. After all existing route validation, catalog checks and abort fence, call admitRun only if supplied; on exact quota_refused valid window return identical sanitized 429 and server-only WeakMap exact request/response/lease marker if admitted lease matches subject. Do not invoke provider callback on refusal. On other/unavailable/exception result no marker; generic legacy complete path and provider-originated 429 unchanged. Exact one-shot consume with response status, method and path; native-work settles existing exact lease only on marker. Keep existing unbound proof and generic status allowlist unchanged. No production port, flags, permission changes or blanket settlement.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
