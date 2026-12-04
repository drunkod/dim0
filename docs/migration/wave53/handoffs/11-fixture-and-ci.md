# Wave 53 exact corrective packet 11
References: https://github.com/drunkod/dim0/issues/117 and https://github.com/drunkod/dim0/issues/133
Implementation source: https://github.com/drunkod/dim0/blob/f4f57558d34b30d0154815f1808701732b6408d8/.github/workflows/patchboard-jazz.yml
Server fixture cleanup must insert a fresh UUID rather than reuse a permanently deleted Jazz row. No acceptance assertions change. Add the distinct wave53-closeout matrix entry without removing any prior journey. Architect has authored full exact expected files. You are only a printing press; execute exactly the following commands in this packet, no other edits, builds, tests, commits, pushes or interpretation. Verify bytes and hashes. Stop after printing.
/bin/mkdir -p "output/integrations/patchboard/apps/server/test"
/bin/cp "expected/integrations/patchboard/apps/server/test/assistant-chat-threads.test.mjs" "output/integrations/patchboard/apps/server/test/assistant-chat-threads.test.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/test/assistant-chat-threads.test.mjs" "output/integrations/patchboard/apps/server/test/assistant-chat-threads.test.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/test/assistant-chat-threads.test.mjs"
/bin/mkdir -p "output/.github/workflows"
/bin/cp "expected/.github/workflows/patchboard-jazz.yml" "output/.github/workflows/patchboard-jazz.yml"
/usr/bin/cmp "expected/.github/workflows/patchboard-jazz.yml" "output/.github/workflows/patchboard-jazz.yml"
/usr/bin/shasum -a 256 "output/.github/workflows/patchboard-jazz.yml"
