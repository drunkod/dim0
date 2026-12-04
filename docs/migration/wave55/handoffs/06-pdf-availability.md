# Wave 55 06-pdf-availability
Issue: https://github.com/drunkod/dim0/issues/81
Pinned baseline: https://github.com/drunkod/dim0/tree/ea25d9246a8b974e9842b752ff5875ccc4d137ab
Prior acceptance: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/docs/migration/wave54/acceptance.md
Compare original DocAttachButton (PDF-only, disabled without a parse client) to Jazz generic attachment (PDF, Markdown, TXT). For a real Jazz Editor with unavailable managed Mistral and no BYOK key, select the existing real synthetic PDF fixture through the actual assistant composer. Assert the key prompt and disabled Upload & Parse, zero parser or document POSTs and unchanged board. No parser mock or live OCR claim. Source: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/components/chat/doc-attach.tsx and https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/webui/src/features/board/harness/chrome/document-upload-dialog.tsx.
The complete replacement files are authored by the architect. Execute only the following literal commands and stop. No independent editing, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave55-pdf-availability-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave55-pdf-availability-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave55-pdf-availability-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave55-pdf-availability-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave55-pdf-availability-proof.mjs
