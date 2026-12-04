# Wave64 01-merge-blocker
Issue https://github.com/drunkod/dim0/issues/117
Pinned source https://github.com/drunkod/dim0/tree/fba4d9828dd962a89ff09ca2c26ae3cbb93fa829
Prior acceptance https://github.com/drunkod/dim0/blob/fba4d982/docs/migration/wave63/117-closure-review.md
#211 5850159f and #212 ce17599f hosted Wave55 failed at helper line108 after 409; a successful read sets notice empty despite blocked controller. Separate terminal notice state from ordinary hydration feedback; preserve existing blocked/reload semantics, and require canonical detach hydration plus blocked picker plus interruption notice, not an earlier transient paint. Exact #211 source supplied under backport/ and current helper separately. Integrator will validate and reconcile, no agent publication. Jobs https://github.com/drunkod/dim0/actions/runs/47313727129/job/144975320185 and https://github.com/drunkod/dim0/actions/runs/47313839165/job/144975694193 .
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/backport/webui/src/features/agent/jazz
/bin/cp expected/backport/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/backport/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/cmp expected/backport/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/backport/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/shasum -a 256 output/backport/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/bin/mkdir -p output/backport/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/backport/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs output/backport/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/usr/bin/cmp expected/backport/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs output/backport/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/usr/bin/shasum -a 256 output/backport/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
