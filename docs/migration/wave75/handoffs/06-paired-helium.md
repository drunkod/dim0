# Wave 75 / 06-paired-helium
Issue https://github.com/drunkod/dim0/issues/118
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
One disposable Owner, same-origin controlled model transport only. First call the actual production endpoint and assert empty discovery plus 503 completion, with no configured adapter. Then intercept only the two managed wire endpoints in this disposable browser. Check expected account/subject headers and selected models; no legacy bearer or caller key. Use shipped UI and actual Jazz persistence, board auto followed by unattached global explicit model. No real model, OAuth, or account grant. The controlled adapter test in packet 01 separately exercises the server contract; this browser fixture proves the real front-end callers, not an enabled provider deployment.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs
