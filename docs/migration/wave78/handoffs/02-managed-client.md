# Wave 78 / 02-managed-client
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline ce797239f2b2229bf50c45948fcfe24713b605d0.
Specification: docs/migration/wave78/contract.md. Precedent: docs/migration/wave77/contract.md, acceptance.md; docs/migration/wave76/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162. Read-only issue context: #118 managed/BYOK parity and #134 exact durable lifecycle.
Optional caller-supplied UUIDv4 runId on JazzManagedModelContext; retain fallback fresh per-client ID for selection/transform/Mapify, validate format, no inference on construction, no automatic retry. Same explicit recovered ID may construct a client in test; reopening actual chats only reads record, never calls this client. No discovery or BYOK changes. Test supplied/recreated ID and fresh ID.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
