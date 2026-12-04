# Stream recovery decision contract

[Issue #134](https://github.com/drunkod/dim0/issues/134). Keep account-deletion-global-drain.ts fail closed before Jazz revocation when hasOutstandingAccountWork is true. Existing account-stream-crash.test.mjs and helpers/wave72-stream-recovery-negative.mjs are registered in the complete integration suite.

| Evidence | Decision |
|---|---|
| Exact live disposer closes its source and response | Existing exact lease settlement, unchanged |
| No termination attestation or only observed exit | Retain lease, block cleanup |
| New/reused or mismatched worker UUID | Retain lease, block cleanup |
| Different subject, operation or lease | Retain all affected leases |
| Title/patch receipt offered for SSE | UNKNOWN_OPERATION or mismatch, retain lease |
| Future authoritative exact-incarnation termination attestation | Requires separately reviewed implementation; not present here |

No new production code or new positive test. Run the existing registered crash regression as part of the full suite. Production deletion remains disabled.
