# Wave 75 / 12-catalog-hydration-proof
Issue https://github.com/drunkod/dim0/issues/118
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
First native browser attempt passed board auto inference once and reached global settings with the saved auto selection. The selector intentionally renders a disabled saved choice before the asynchronous authenticated catalog resolves. Wait for the complete exact advertised option list on both surfaces using expect.poll; do not skip availability, selected model, call count, thread, or Mapify checks. Test-only correction.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave75-managed-model-proof.mjs
