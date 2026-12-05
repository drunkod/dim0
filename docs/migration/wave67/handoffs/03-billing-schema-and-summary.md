# Wave67 03-billing-schema-and-summary
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/b25962ca07477ec85bdadc88b0577cbc012ab2dc
Prior acceptance https://github.com/drunkod/dim0/blob/b25962ca/docs/migration/wave66/acceptance.md
The architect already inspected the issue and pinned source. Links are human provenance, NOT browsing tasks. All required implementation bytes are below expected/. No network, upstream verification, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Original flag/key contract: https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/utils/billing/stripe_config.py and original effective status https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/datatypes/user_billing.py . Add exactly two server-only tables centrally (billing and internal account cleanup receipt); integrator generates migration and both permission profiles. Canonical billing state keyed by mapped account ID; plan resolved from active/trialing/past_due, canceled/incomplete downgrade, scheduled expiry at period end. Explicit incremental readiness switch PATCHBOARD_JAZZ_BILLING_SUMMARY_ENABLED plus original flag and complete keys. No key values returned, no provider calls, no fabricated checkout/portal/webhook, no UI mutation endpoint. OSS disabled plus plan and no paid quota. GET summary requires expected account header; no arbitrary account input. This is a staged read-only summary and owned-board cap, not full payment lifecycle.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/schema.ts
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/jazz-billing.ts output/integrations/patchboard/apps/server/src/jazz-billing.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/jazz-billing.ts output/integrations/patchboard/apps/server/src/jazz-billing.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/jazz-billing.ts
