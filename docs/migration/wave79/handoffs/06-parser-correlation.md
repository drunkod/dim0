# Wave 79 / 06-parser-correlation
Issues: https://github.com/drunkod/dim0/issues/124, https://github.com/drunkod/dim0/issues/118
Pinned local baseline 7a81bb12cf843f8e5374204288af482909464dd1.
Specification: docs/migration/wave79/contract.md. Precedent: docs/migration/wave78/contract.md, acceptance.md; docs/migration/wave77/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L90; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L409.
Existing OCR is an explicitly user-driven board upload, not a native model tool; doc_search reads canonical Jazz chunks and is not metered OCR. Add optional explicit board-bound context to parseJazzDocument and ingestJazzDocument, check exact board/account/subject on ingest, reject global or foreign board, verify originating lifetime and identity before PDF transport and after response/parse, preserve upload size/type/page bounds, replacement confirmation, quota and writable board guard, authoritative Jazz write and independent request_id. With context only, send same first-party run/account headers, existing BYOK key only on this request. All current upload UI call sites omit context, standalone remains header-free and cannot inherit a completed chat ID; no ambient lookup, new parse tool, global attachment OCR or automatic upload. Explicit seam qualified by adapter tests, not claim of reachable in-chat OCR.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-document-parser.ts output/webui/src/features/agent/jazz/jazz-document-parser.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-document-parser.ts output/webui/src/features/agent/jazz/jazz-document-parser.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-document-parser.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/ingest-jazz-document.ts output/webui/src/features/agent/jazz/ingest-jazz-document.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/ingest-jazz-document.ts output/webui/src/features/agent/jazz/ingest-jazz-document.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/ingest-jazz-document.ts
