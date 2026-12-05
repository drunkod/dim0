# Wave 82 / 05-native-connection-boundary
Issues: https://github.com/drunkod/dim0/issues/115
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Verify the local workspace remains reachable with no configured native account transport. Offline indicator only appears after a verified signed-in session; do not seed readOfflineIdentity or claim a signed-out probe proves backend outage/recovery. Record why stopping/restarting a disposable backend cannot affect the current packaged origin. No permission/security change or fake session.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/connection_boundary.py output/docs/migration/wave82/native/connection_boundary.py
/usr/bin/cmp expected/docs/migration/wave82/native/connection_boundary.py output/docs/migration/wave82/native/connection_boundary.py
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/connection_boundary.py
