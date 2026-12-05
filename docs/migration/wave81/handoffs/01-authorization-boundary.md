# Wave 81 / 01-authorization-boundary
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/57, https://github.com/drunkod/dim0/issues/134
Pinned local baseline 7bf8237b35faec72e8136a383c3dea86a9d6d6e4.
Specification: docs/migration/wave81/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave80/contract.md ; docs/migration/wave80/acceptance.md.
Document exact source/role/commit boundary, not a speculative design. Both existing protected write leases and transactional role checks remain unmodified. No new grant or changes to permission policy. Reuse existing fixture admission only.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/docs/migration/wave81
/bin/cp expected/docs/migration/wave81/contract.md output/docs/migration/wave81/contract.md
/usr/bin/cmp expected/docs/migration/wave81/contract.md output/docs/migration/wave81/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave81/contract.md
/bin/mkdir -p output/docs/migration/wave81
/bin/cp expected/docs/migration/wave81/authorization-trace.md output/docs/migration/wave81/authorization-trace.md
/usr/bin/cmp expected/docs/migration/wave81/authorization-trace.md output/docs/migration/wave81/authorization-trace.md
/usr/bin/shasum -a 256 output/docs/migration/wave81/authorization-trace.md
