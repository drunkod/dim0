# Wave68 11-provider-boundary-correction
Issues https://github.com/drunkod/dim0/issues/134 https://github.com/drunkod/dim0/issues/130 https://github.com/drunkod/dim0/issues/129
Pinned parent https://github.com/drunkod/dim0/tree/2084bdf6f0cd68b596ce0ca3bc7a843152770634
Evidence: disposable real Better Auth fixture confirms createdAt/expiresAt stored as canonical ISO UTC strings; Wave67 fixtures store integer ms. Preserve exact subject and expiry checks with strict shared conversion. Python original history extractor takes self. Distinguish invalid signed event/command from provider response schema errors and bound command body. Stripe origin must match private origin when configured.
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/private-auth
/bin/cp expected/integrations/patchboard/apps/server/src/private-auth/session-timestamps.ts output/integrations/patchboard/apps/server/src/private-auth/session-timestamps.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-auth/session-timestamps.ts output/integrations/patchboard/apps/server/src/private-auth/session-timestamps.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-auth/session-timestamps.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts
/bin/mkdir -p output/backend/test/unit/api/router
/bin/cp expected/backend/test/unit/api/router/test_jazz_newsletter_service.py output/backend/test/unit/api/router/test_jazz_newsletter_service.py
/usr/bin/cmp expected/backend/test/unit/api/router/test_jazz_newsletter_service.py output/backend/test/unit/api/router/test_jazz_newsletter_service.py
/usr/bin/shasum -a 256 output/backend/test/unit/api/router/test_jazz_newsletter_service.py
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/stripe-test-webhook.ts output/integrations/patchboard/apps/server/src/stripe-test-webhook.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/stripe-test-webhook.ts output/integrations/patchboard/apps/server/src/stripe-test-webhook.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/stripe-test-webhook.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/stripe-test-sessions.ts output/integrations/patchboard/apps/server/src/stripe-test-sessions.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/stripe-test-sessions.ts output/integrations/patchboard/apps/server/src/stripe-test-sessions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/stripe-test-sessions.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/stripe-test-client.ts output/integrations/patchboard/apps/server/src/stripe-test-client.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/stripe-test-client.ts output/integrations/patchboard/apps/server/src/stripe-test-client.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/stripe-test-client.ts
