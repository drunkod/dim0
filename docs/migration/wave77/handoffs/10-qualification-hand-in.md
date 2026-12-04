# Wave 77 / 10-qualification-hand-in
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/134
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Register seven new server test files once, preserve all existing tests. Pin exact contract, release state and qualification procedure before launch. Integrator records actual source tree, verified manifests, focused tests and full required integration, typechecks/lint and single corrected Wave76 Helium denial journey because the client sends a new header. Keep production unbound. Do not claim test passes before integrator observes them.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/docs/migration/wave77
/bin/cp expected/docs/migration/wave77/contract.md output/docs/migration/wave77/contract.md
/usr/bin/cmp expected/docs/migration/wave77/contract.md output/docs/migration/wave77/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave77/contract.md
/bin/mkdir -p output/docs/migration/wave77
/bin/cp expected/docs/migration/wave77/release-comparison.md output/docs/migration/wave77/release-comparison.md
/usr/bin/cmp expected/docs/migration/wave77/release-comparison.md output/docs/migration/wave77/release-comparison.md
/usr/bin/shasum -a 256 output/docs/migration/wave77/release-comparison.md
