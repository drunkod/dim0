# Wave 53 exact corrective packet 12
References: https://github.com/drunkod/dim0/issues/117 and https://github.com/drunkod/dim0/issues/109
Existing helper: https://github.com/drunkod/dim0/blob/f4f57558d34b30d0154815f1808701732b6408d8/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
Browser assertion at global-chat-proof.mjs:49: owner.credential absent because globalChat mode omitted the new Wave53 flag. Reuse existing disposable virtual WebAuthn authenticator capture. No weakening of sign-in, membership, isolation or other assertions. Architect authored exact file. Execute only these commands in this packet and stop, no other edits, builds, tests, commits or pushes.
/bin/mkdir -p "output/integrations/patchboard/apps/web/test"
/bin/cp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
