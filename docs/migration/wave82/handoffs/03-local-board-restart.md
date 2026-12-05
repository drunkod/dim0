# Wave 82 / 03-local-board-restart
Issues: https://github.com/drunkod/dim0/issues/115
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Use actual native New Board, Note tool, pointer drag and text editor; only read the fresh unique-bundle SQLite database, using schema.ts/sqlite-schema.ts, never write directly. Confirm one local-only board and its one note, record exact IDs and saved body in oplog, gracefully quit then relaunch same isolated bundle, reopen from dashboard and compare canonical SQLite IDs/content plus visible note. If inaccessible native editor or no canonical readback stop and preserve failure.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/local_restart.py output/docs/migration/wave82/native/local_restart.py
/usr/bin/cmp expected/docs/migration/wave82/native/local_restart.py output/docs/migration/wave82/native/local_restart.py
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/local_restart.py
