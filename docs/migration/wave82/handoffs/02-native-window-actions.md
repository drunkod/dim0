# Wave 82 / 02-native-window-actions
Issues: https://github.com/drunkod/dim0/issues/115
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Use real Accessibility UI actions and PID-targeted CoreGraphics gestures only on the unique disposable bundle. Require existing AX trust (no prompt/grant), verify exact bundle URL+identifier on every action, bounded native snapshot. Check original title bar drag, custom Minimize/Maximize/Restore, native fullscreen only when exposed, graceful restore. Close deferred to last phase. Never inject DOM or mock state. Screenshots only exact app window if existing capture allowed.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/native-probe.swift output/docs/migration/wave82/native/native-probe.swift
/usr/bin/cmp expected/docs/migration/wave82/native/native-probe.swift output/docs/migration/wave82/native/native-probe.swift
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/native-probe.swift
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/window_actions.py output/docs/migration/wave82/native/window_actions.py
/usr/bin/cmp expected/docs/migration/wave82/native/window_actions.py output/docs/migration/wave82/native/window_actions.py
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/window_actions.py
