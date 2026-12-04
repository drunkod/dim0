# Wave 71 06-cross-process-admission
Issue https://github.com/drunkod/dim0/issues/134
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline 8f166fcf7def8a54b53fd064f7f3dc15d6155ea8; docs/migration/wave70/acceptance.md. Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Source review: existing uncached shared-SQLite predicate and atomic INSERT SELECT already deny a new native work reservation after another process commits the fence. Preserve the existing admission and session checks, clarify authority and prove in worker09 actual HTTP acceptance. Do not introduce redundant process-local caching or new permissions. Same shared auth SQLite file only; distinct stores and generic auth/SDK/webhook ingress not covered.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts
/bin/mkdir -p output/docs/migration/wave71
/bin/cp expected/docs/migration/wave71/134-admission-scope.md output/docs/migration/wave71/134-admission-scope.md
/usr/bin/cmp expected/docs/migration/wave71/134-admission-scope.md output/docs/migration/wave71/134-admission-scope.md
/usr/bin/shasum -a 256 output/docs/migration/wave71/134-admission-scope.md
