# Wave 82 / 01-pinned-native-build
Issues: https://github.com/drunkod/dim0/issues/115
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Cargo manifest is app 0.3.103; lock root app is 0.3.71. Correct only the root application version, preserve every registry dependency version/checksum. The scratch copy resolves locked public dependencies with a dedicated CARGO_HOME. Build once from a clean archive of e0195c6b plus this one verified byte change, no .env, isolated target, unique application ID; keep original native capabilities, local bundled frontend, normal ad-hoc signing, no production or actual account. Integrator alone invokes the build. Debug bundle intentionally used for faster native QA, not release packaging.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src-tauri
/bin/cp expected/webui/src-tauri/Cargo.lock output/webui/src-tauri/Cargo.lock
/usr/bin/cmp expected/webui/src-tauri/Cargo.lock output/webui/src-tauri/Cargo.lock
/usr/bin/shasum -a 256 output/webui/src-tauri/Cargo.lock
/bin/mkdir -p output/docs/migration/wave82
/bin/cp expected/docs/migration/wave82/contract.md output/docs/migration/wave82/contract.md
/usr/bin/cmp expected/docs/migration/wave82/contract.md output/docs/migration/wave82/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave82/contract.md
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/build-disposable.sh output/docs/migration/wave82/native/build-disposable.sh
/usr/bin/cmp expected/docs/migration/wave82/native/build-disposable.sh output/docs/migration/wave82/native/build-disposable.sh
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/build-disposable.sh
