# Wave 52 invitation-role-and-original-fixture
Issue https://github.com/drunkod/dim0/issues/109
Pinned base https://github.com/drunkod/dim0/commit/73b323ab152663b9cb5259f3bc95a7cccd117b7d
References:
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/server/test/bearer-invite-role-version.test.mjs
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/web/test/native-invitation-proof.mjs
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/server/src/account-adapters/bearer-invitation-claim.ts

Retain existing claimBearerInvitation implementation and role CAS tests. Add expired single-use and revoked newcomer plus owner idempotency no extra member. Adapt the existing standalone native invitation fixture to automatic return to exact original role landing, verify membership not granted and canvas 403 before Accept. Keep later leave/reload/cancel, consumed link and real OAuth priority assertions. Support explicit Helium flag; avoid running two builds if shared new fixture covers target. No historical token reinterpretation.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
integrations/patchboard/apps/server/test/bearer-invite-role-version.test.mjs ff56dd1b5a673fbfd5f7582c0a3a505eaa87aabd4094bbb78d7d4a9d73761d30
integrations/patchboard/apps/web/test/native-invitation-proof.mjs 6e342881cb97f8d4bd5c670510460e2f4f7271e887505d1bee762e9f5e151820

/bin/mkdir -p "output/integrations/patchboard/apps/server/test"
/bin/cp "expected/integrations/patchboard/apps/server/test/bearer-invite-role-version.test.mjs" "output/integrations/patchboard/apps/server/test/bearer-invite-role-version.test.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/test/bearer-invite-role-version.test.mjs" "output/integrations/patchboard/apps/server/test/bearer-invite-role-version.test.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/test/bearer-invite-role-version.test.mjs"
/bin/mkdir -p "output/integrations/patchboard/apps/web/test"
/bin/cp "expected/integrations/patchboard/apps/web/test/native-invitation-proof.mjs" "output/integrations/patchboard/apps/web/test/native-invitation-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/native-invitation-proof.mjs" "output/integrations/patchboard/apps/web/test/native-invitation-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/native-invitation-proof.mjs"
