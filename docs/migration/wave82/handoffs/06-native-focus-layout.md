# Wave 82 / 06-native-focus-layout
Issues: https://github.com/drunkod/dim0/issues/115
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Use one native app and exact native window measurements at 900x600 and 1440x900 logical points. Use actual Tab and focused AX node, verify three title buttons and sidebar reachable/within measured window. Capture only exact fixture window, no screen capture permission grant. Orchestrator launches isolated bundle, runs phases sequentially, records all failures, preserves fixture profile, close last. No forced process kill, no unrelated window access.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/native_qa.py output/docs/migration/wave82/native/native_qa.py
/usr/bin/cmp expected/docs/migration/wave82/native/native_qa.py output/docs/migration/wave82/native/native_qa.py
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/native_qa.py
