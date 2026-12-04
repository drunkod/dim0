# Wave53 visibility and combined proof
Issue https://github.com/drunkod/dim0/issues/133
Related #109 #117 #81
Base e40f6f1c71776654aa847c514f3e3a3d82390e5e
References:
https://github.com/drunkod/dim0/blob/c970d93ba182601bd00494f6e52b3804f18197dc/docs/migration/wave52/133-visibility-contract.md
https://github.com/drunkod/dim0/blob/1bf00bae/backend/test/unit/api/router/test_boards_visibility_router.py
https://github.com/drunkod/dim0/blob/c970d93ba182601bd00494f6e52b3804f18197dc/integrations/patchboard/apps/web/test/helpers/wave52-invitation-proof.mjs

Real SQLite private/public/private CAS and restart, existing owner/editor/viewer/nonmember permissions, strict MCP domain read functions unchanged. Browser fresh board with explicit owner PATCH, all four roles/read+write at every phase, same membership, independent OAuth MCP grant on another board cannot read target, no extra grants or directory enumeration, asset/doc APIs denied, real public board direct mount and re-privatization eviction. Wave52 private-default probe must now require version (400 instead of historical 404). Add ordinary-board return to passing invite journey. One combined runner with global association/direct sign-in, invitation, selection, visibility. Integrator will add matrix registration after merge. No tests omitted. Strict printing press: copy exact authored files only; no builds/tests/commits/pushes.
Expected SHA-256:
integrations/patchboard/apps/server/test/board-visibility.test.mjs 0c4f179762fbaf92a1dbc540f625ce066bdb4b5b297f1f436c3f243a29e040dc
integrations/patchboard/apps/web/test/helpers/wave53-visibility-proof.mjs ed0c6b10ec052c1677c7716eaa8ea7698f49eda80b1c26dcd21a54522aec3dc4
integrations/patchboard/apps/web/test/helpers/wave52-visibility-proof.mjs 4aa7734a14df8022b0e2521d7d646393ec027ce014522466af9203134b127d3f
integrations/patchboard/apps/web/test/helpers/wave52-invitation-proof.mjs 08e19376165326ea73da6b576577312a2c44235878d85341d899f35e86ba141e
integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs 060d4d9682c36509adf3a8bcb3c1a96db49151d1a4c92ed522f344baa9865bda
integrations/patchboard/package.json 0ecc993fb85e416c2076ff14b1e2632186adf14a32f826e2345b94dc9ef9d5cf

/bin/mkdir -p "output/integrations/patchboard/apps/server/test"
/bin/cp "expected/integrations/patchboard/apps/server/test/board-visibility.test.mjs" "output/integrations/patchboard/apps/server/test/board-visibility.test.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/test/board-visibility.test.mjs" "output/integrations/patchboard/apps/server/test/board-visibility.test.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/test/board-visibility.test.mjs"
/bin/mkdir -p "output/integrations/patchboard/apps/web/test/helpers"
/bin/cp "expected/integrations/patchboard/apps/web/test/helpers/wave53-visibility-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave53-visibility-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/helpers/wave53-visibility-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave53-visibility-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/helpers/wave53-visibility-proof.mjs"
/bin/mkdir -p "output/integrations/patchboard/apps/web/test/helpers"
/bin/cp "expected/integrations/patchboard/apps/web/test/helpers/wave52-visibility-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave52-visibility-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/helpers/wave52-visibility-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave52-visibility-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/helpers/wave52-visibility-proof.mjs"
/bin/mkdir -p "output/integrations/patchboard/apps/web/test/helpers"
/bin/cp "expected/integrations/patchboard/apps/web/test/helpers/wave52-invitation-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave52-invitation-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/helpers/wave52-invitation-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave52-invitation-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/helpers/wave52-invitation-proof.mjs"
/bin/mkdir -p "output/integrations/patchboard/apps/web/test"
/bin/cp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/bin/mkdir -p "output/integrations/patchboard"
/bin/cp "expected/integrations/patchboard/package.json" "output/integrations/patchboard/package.json"
/usr/bin/cmp "expected/integrations/patchboard/package.json" "output/integrations/patchboard/package.json"
/usr/bin/shasum -a 256 "output/integrations/patchboard/package.json"
