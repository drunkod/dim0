# Wave 73 / 01-revision-service
Issue: https://github.com/drunkod/dim0/issues/131
Prior root-folder contract: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md
Local baseline a472015fc8b2c21f5e9bce05aa1b5ab14424322e.
Extend only the explicit deletion slice to an eligible empty child of an eligible root folder. Preserve existing root snapshot tag. New child tag includes exact parent reference and durable parent incarnation anchor in the existing private revision head, inserted in the deletion transaction without modifying the parent public record. At restore reject absent, altered, recreated or unanchored parent, wrong writer/version/digest, surviving references and full layer. Reuse existing validation, CAS, receipt and permissions. No schema or permission change.
All source bytes are architect-authored. Copy only the listed files to output. Do not design, edit, build, test, commit, push or access external services. Stop on any mismatch. Run only these commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/canvas-note-revisions.ts output/integrations/patchboard/apps/server/src/canvas-note-revisions.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/canvas-note-revisions.ts output/integrations/patchboard/apps/server/src/canvas-note-revisions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/canvas-note-revisions.ts
