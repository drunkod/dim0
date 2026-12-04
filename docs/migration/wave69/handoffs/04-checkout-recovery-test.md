# Wave69 04-checkout-recovery-test
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/e7326d46ef260717c384f8957f5775c5f9e8e614
Prior acceptance https://github.com/drunkod/dim0/blob/e7326d46/docs/migration/wave68/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Run only under the integrator on disposable Jazz storage. Deterministic two-account provider fixture tests expired, complete, active subscription, lost response, concurrent replacement, retired replay, and restart. No live Stripe.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/stripe-checkout-recovery.test.mjs output/integrations/patchboard/apps/server/test/stripe-checkout-recovery.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/stripe-checkout-recovery.test.mjs output/integrations/patchboard/apps/server/test/stripe-checkout-recovery.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/stripe-checkout-recovery.test.mjs
