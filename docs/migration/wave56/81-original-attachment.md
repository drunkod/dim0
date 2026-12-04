# #81 — original signed-in PDF prerequisite

Original DocAttachButton calls useLocalDocUpload -> resolveParseClient({signedIn,byokKey}). Original signed-in resolution prefers managed /ai/parse (Mistral OCR) and may fall back to a configured BYOK credential. Signed-out, no credential: disabled. Source: [original doc-parse.ts](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/doc-parse.ts).

Jazz generic composer attachment admits PDF, Markdown and text. [Wave 55 actual Editor browser evidence](https://github.com/drunkod/dim0/blob/01411667/docs/migration/wave55/evidence/wave55-pdf-availability-result.json) confirms PDF-specific disabled submit and zero writes without managed or per-upload provider key.

At inspection no authorized Mistral environment credential was present. A matched original signed-in acceptance requires an authorized original managed parser or BYOK Mistral and an original authenticated runtime configured to use it, compared with Jazz using the same real provider/fixture. Do not treat source comparison or controlled PDFKit as real OCR. No stored secrets inspected, no provider call made.
