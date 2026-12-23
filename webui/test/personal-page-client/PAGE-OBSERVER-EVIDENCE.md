# Synthetic Personal Page observation tests — source-only

These checks assert future observed traces, not product runtime, browser, OAuth or actual authority. The request/cancellation observer from dc8c199 has 23 fixtures. The version and bootstrap-recovery observers have 29 fixtures each. E2E worker's consolidated in-memory Node run: 81/81 pass, exit 0. No new real network operations.

Interpret observer `generation` as an instrumentation-assigned, incrementing **visible request lease** identifier, not the product's opaque `authorityRevision`. Tab hide/show may retain the same product authority revision but starts a new visible request lease. The observer derives the current durable binding only from independently verified fresh identity and canonical Page/locator/lifetime/epoch evidence. It does not derive authority from the event stream or raw GET. A future real observer must correlate actual lease and actual abort events, and use normalized confirmed personal-rule fingerprints without raw private data. Snapshot version watermarks are scoped to one verified durable binding and never inferred from visibility generation alone. Observer's retained historical map is a QA assertion aid, not a requirement to retain private user state after session/ACL revocation.

Run only pure tests with ordinary Node:
`node --test page-trace-evidence.test.mjs page-version-evidence.test.mjs page-bootstrap-recovery-evidence.test.mjs`

No live trace or mounted Page acceptance claimed. Production candidate unchanged; separate QA branch only.
