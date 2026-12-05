# Wave 82 / 11-native-build-quoting
Issues: https://github.com/drunkod/dim0/issues/115
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Correct the architect-authored embedded JSON writer quoting error before any actual build. Exact same native source/flags/unique bundle identity strategy; no dependency, capability or configuration setting change. Integrator retains original failed pre-compilation log.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/build-disposable.sh output/docs/migration/wave82/native/build-disposable.sh
/usr/bin/cmp expected/docs/migration/wave82/native/build-disposable.sh output/docs/migration/wave82/native/build-disposable.sh
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/build-disposable.sh
