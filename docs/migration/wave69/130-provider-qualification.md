# Stripe test-mode acceptance

No authorized Stripe test secret, webhook secret or Basic/Plus price IDs were present in the inspected process environment. No live Stripe session or charge was attempted. The readiness check requires the existing billing flags, explicit PATCHBOARD_JAZZ_STRIPE_TEST_ENABLED=1, sk_test_ secret, whsec_ secret, distinct configured price IDs and matching HTTPS APP_BASE_URL. A separate disposable account and a provider-authorized test configuration are required before actual checkout, portal and webhook acceptance. The fixture is not provider acceptance.

The UI offers explicit same-plan replacement only after the backend returns CHECKOUT_EXPIRED for the current authenticated reservation. A stable replacement request is retained across an uncertain response while the component remains mounted; refreshing the verified summary recovers the current reservation. No automatic navigation or replacement on unknown provider failure.
