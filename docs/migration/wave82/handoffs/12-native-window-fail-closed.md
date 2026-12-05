# Wave 82 / 12-native-window-fail-closed
Issues: https://github.com/drunkod/dim0/issues/115
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Observed remote session returned AXApplication from both window attributes, missing native geometry; explicit activation failed. Tighten QA harness only: require AXWindow role and geometry, restrict snapshots to web area, activation before launch UI checks, stop all later gestures if launch not qualified, preserve restart evidence separately. No production code, OS permissions, alternative automation or new launch; retain failed native evidence and graceful disposal.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/native-probe.swift output/docs/migration/wave82/native/native-probe.swift
/usr/bin/cmp expected/docs/migration/wave82/native/native-probe.swift output/docs/migration/wave82/native/native-probe.swift
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/native-probe.swift
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/native_qa.py output/docs/migration/wave82/native/native_qa.py
/usr/bin/cmp expected/docs/migration/wave82/native/native_qa.py output/docs/migration/wave82/native/native_qa.py
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/native_qa.py
