# Wave 51 global-request-and-account-browser
Issue https://github.com/drunkod/dim0/issues/117
Pinned base https://github.com/drunkod/dim0/commit/5890fca94259348511c9dbd236847985a7d9499a
References:
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/integrations/patchboard/apps/web/test/helpers/global-chat-proof.mjs
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/integrations/patchboard/apps/web/test/helpers/thread-retry-proof.mjs
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/webui/src/features/agent/jazz/jazz-global-turn.ts

Actual authenticated Jazz fixture with explicit note sentinel. Assert request plain/attach/remove, no board writes, provider fixture issues fetch, original confirmation deny causes zero requests, allow once one controlled service call and persisted trace. Switch authenticated account using normal passkey UI in sibling tab while original tab remains mounted and provider response held; after B sees no A content, release response, reauthenticate A and compare exact original committed transcript. No cookie injection, live provider claim, or fake draft proof; held turn is canceled after account change, not resumed.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs 85f52cece12322018584e1fe817e4ccf80af6a49bdea87380a92265d13603541

/bin/mkdir -p "output/integrations/patchboard/apps/web/test/helpers"
/bin/cp "expected/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs"
