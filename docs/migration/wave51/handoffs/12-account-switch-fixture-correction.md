# Wave 51 account-switch fixture correction
Issue https://github.com/drunkod/dim0/issues/117
Pinned base https://github.com/drunkod/dim0/commit/5890fca9
First run passed attachment, removal and both fetch confirmations then stopped on duplicate Sign out controls. Scope to actual sidebar. Type a real unsent draft in blank chat before starting held turn, verify it exists before switching account and is empty for B. Add focused global-only runner option; preserve shared hosted gate. No production changes.
STRICT PRINTING PRESS. Run only these literal commands, no builds/tests/commits/pushes.
Expected SHA256 f1ca0d8f176088dd76e4f648007d0df9383b39a6cd1cbd00eed05dcb88dd5b18
/bin/mkdir -p "output/integrations/patchboard/apps/web/test/helpers"
/bin/cp "expected/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs"
Expected SHA256 b4f7b0e5492e626b049305393ce14412805c87f177c81da3c7961e63f8015c82
/bin/mkdir -p "output/integrations/patchboard/apps/web/test"
/bin/cp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
