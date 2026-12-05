# Wave 71 02-shared-node-entitlement
Issue https://github.com/drunkod/dim0/issues/130
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline 8f166fcf7def8a54b53fd064f7f3dc15d6155ea8; docs/migration/wave70/acceptance.md. Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Original registry https://github.com/drunkod/dim0/blob/c8223e22/webui/src/features/board/lib/board-limit.ts. Classify live canonical note.style.type, document top-level. Shared limits and per-type counts, separately count legacy mini-app. Reuse existing board-wide documentQuotaVersion CAS for all capped allocations, retaining exact document exports and error code. No new schema or permissions.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts output/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts output/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/jazz-document-quota.ts output/integrations/patchboard/apps/server/src/jazz-document-quota.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/jazz-document-quota.ts output/integrations/patchboard/apps/server/src/jazz-document-quota.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/jazz-document-quota.ts
