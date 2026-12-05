# Wave 80 / 10-migration-correction-and-qualification
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/130, https://github.com/drunkod/dim0/issues/134
Pinned local baseline 3afaf5b626452ef53d8d3a28e15399e1bff285cc.
Specification: docs/migration/wave80/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave79/contract.md ; docs/migration/wave79/acceptance.md.
Register local tracker test in required integration and observation browser proof; do not skip original tests. Author exact-tree migration proof script for integrator: verify unchanged pinned #216/#217/#218/correction ancestry, three tree-only simulations and exact corrected three full equality assertions. Export tracked integration source of corrected reconciled tree into disposable directory, clone existing matching locked dependencies with relative workspace links, verify schema resolves inside disposable tree, run exactly the three full migration regressions with empty provider environment and synthetic fixtures. No actual git merge, branch mutation, push, real data, real billing or grants. Retain evidence and compare exact tree. Document local contract and final qualification separately.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/docs/migration/wave80
/bin/cp expected/docs/migration/wave80/contract.md output/docs/migration/wave80/contract.md
/usr/bin/cmp expected/docs/migration/wave80/contract.md output/docs/migration/wave80/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave80/contract.md
/bin/mkdir -p output/docs/migration/wave80
/bin/cp expected/docs/migration/wave80/qualify-reconciled-migrations.sh output/docs/migration/wave80/qualify-reconciled-migrations.sh
/usr/bin/cmp expected/docs/migration/wave80/qualify-reconciled-migrations.sh output/docs/migration/wave80/qualify-reconciled-migrations.sh
/usr/bin/shasum -a 256 output/docs/migration/wave80/qualify-reconciled-migrations.sh
