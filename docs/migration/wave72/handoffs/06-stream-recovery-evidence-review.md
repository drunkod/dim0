# Wave 72 06-stream-recovery-evidence-review
Issue https://github.com/drunkod/dim0/issues/134
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline b4713143e86ed6e2a4ac2d954092f74702c277bb; docs/migration/wave71/acceptance.md. All analysis and Git comparisons are ALREADY completed by the architect. This directory is intentionally not a Git repository. The exact final files are supplied under expected/. Links are human provenance, not browsing tasks. No network, independent design, inspection of external paths, edits, builds, tests, commits, pushes, merges or permissions changes. Execute ONLY these exact copy and comparison commands.
Review of existing ledger: exact subject, stream lease ID, operation READ canvas SSE, opened_at_ms and per-process random worker_id are durable, but operation_identity is null and there is no durable trusted mapping of worker UUID to OS process instance and verified exit. A PID, timeout, restarted UUID or absent connection is insufficient. Existing native title/patch receipt recovery must never release stream reservations. Do not implement an unproven settlement endpoint or change deletion flags.
/bin/mkdir -p output/docs/migration/wave72
/bin/cp expected/docs/migration/wave72/134-stream-recovery-contract.md output/docs/migration/wave72/134-stream-recovery-contract.md
/usr/bin/cmp expected/docs/migration/wave72/134-stream-recovery-contract.md output/docs/migration/wave72/134-stream-recovery-contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave72/134-stream-recovery-contract.md
