# Wave67 07-deletion-disposition-and-preview
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/b25962ca07477ec85bdadc88b0577cbc012ab2dc
Original hard delete https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/store/postgres/user.py#L218
Architect has verified the issue and exact source; links are human provenance, not browsing tasks. All required implementation bytes are below expected/. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Map every record class against original FK behavior and current Jazz ownership. Explicitly block owned boards/workspace ownership and access-granting paid billing until individually resolved; remove no independent records. Collect canonical A-only private records and relationships in shared typed helper, count without exposing IDs/content. Read-only preview GET requires expected account header; mutation_available=false. No production destructive endpoint, no real account deletion, no new UI. Worker 04 owns shared route; worker 09 reuses exact collector in atomic cleanup.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-preflight.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-preflight.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-preflight.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-preflight.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-preflight.ts
/bin/mkdir -p output/docs/migration/wave67
/bin/cp expected/docs/migration/wave67/134-deletion-disposition.md output/docs/migration/wave67/134-deletion-disposition.md
/usr/bin/cmp expected/docs/migration/wave67/134-deletion-disposition.md output/docs/migration/wave67/134-deletion-disposition.md
/usr/bin/shasum -a 256 output/docs/migration/wave67/134-deletion-disposition.md
