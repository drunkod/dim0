# Wave69 03-expired-checkout
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/e7326d46ef260717c384f8957f5775c5f9e8e614
Prior acceptance https://github.com/drunkod/dim0/blob/e7326d46/docs/migration/wave68/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
https://docs.stripe.com/api/checkout/sessions/object and https://docs.stripe.com/api/idempotent_requests. Explicit replacement only after exact expired provider session and no active subscriptions; CAS, immutable retired key and same-customer replacement. Never replay a retired request or release unknown outcomes. New board quota version is reserved for worker 05.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/stripe-test-sessions.ts output/integrations/patchboard/apps/server/src/stripe-test-sessions.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/stripe-test-sessions.ts output/integrations/patchboard/apps/server/src/stripe-test-sessions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/stripe-test-sessions.ts
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/schema.ts
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
