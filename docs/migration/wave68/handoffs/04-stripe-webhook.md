# Wave68 04-stripe-webhook
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/2084bdf6f0cd68b596ce0ca3bc7a843152770634
Prior acceptance https://github.com/drunkod/dim0/blob/2084bdf6/docs/migration/wave67/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Original signature implementation https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/utils/billing/stripe_webhook.py; https://docs.stripe.com/webhooks . Bounded raw request, strict five-minute HMAC v1 with timing-safe compare, then strict test event identity and object/customer validation. No event body used as entitlement snapshot; call worker 05 reconciliation for settled checkout and subscription notifications. Ignore unsupported/unsettled events; no cookies, no live/connect events. Shared HTTP router is owned centrally by worker 07/08, do not edit it.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/stripe-test-webhook.ts output/integrations/patchboard/apps/server/src/stripe-test-webhook.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/stripe-test-webhook.ts output/integrations/patchboard/apps/server/src/stripe-test-webhook.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/stripe-test-webhook.ts
