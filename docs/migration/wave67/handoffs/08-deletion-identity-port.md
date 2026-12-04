# Wave67 08-deletion-identity-port
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/b25962ca07477ec85bdadc88b0577cbc012ab2dc
Prior acceptance https://github.com/drunkod/dim0/blob/b25962ca/docs/migration/wave66/acceptance.md
Architect has verified the issue and exact source; links are human provenance, not browsing tasks. All required implementation bytes are below expected/. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Implement only the unmounted identity admission/drain port. Use the exact fresh verified proof plus confirmation contract, canonical SQL subject/account mapping, durable exact-intent fence, existing MCP grant revocation receipts and write leases. Never connect this port to production HTTP or auth lifecycle. The future caller must provide verified passkey reauthentication and a global admission fence; no actual user/passkey deletion. Fixture-only use.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts
