# Wave111 request authority findings

[Wave110 baseline](../wave110/authority-map.md). Scope: disposable installed-browser PDF and offline caption/resize, plus device-only document upload/reopen. The audit observes browser-context HTTP/WebSocket requests; independent MCP readback is verified by SDK responses.

| Path | Authority / observation |
| --- | --- |
| /patchboard-private/api/document-parser | Authenticated provider adapter; stateless OCR response. External Mistral response controlled; no business write. |
| /patchboard-private/api/canvas/write-document | Jazz document entity and chunk transaction; versioned replacement. |
| /patchboard-private/api/canvas/doc-search, /canvas/entity, /canvas/delete | Canonical Jazz chunks and entity, versioned search/delete; independent MCP uses same implementation. |
| /patchboard-private/api/canvas/format, /canvas/patch | Jazz geometry and text receipts; IndexedDB immutable pending journal, not business authority. |
| Local document picker | Device-only IndexedDB documents and chunks; rebuilt local document search index, no Jazz document calls. |
| GET /ai/models | Two confirmed legacy model catalog GET requests on local board. SettingsButton/SettingsDialog -> useModelCatalog (webui/src/features/agent/api/use-model-catalog.ts). |
| GET /utils family | Two unresolved GET requests on local board; CodeGraph pingServer -> connection-state -> /utils/ping is a candidate liveness path, and useListAvailableServices is another source-level /utils route. Exact runtime path not confirmed. Strict full audit failed. |

Strict clean assertion runs before local journey; final report retains all requests and explicitly flags full cutover false when metadata dependencies are present. The final assertion rejected two unclassified /utils-family requests; no complete-cutover claim. Live OCR is blocked by absent configured credentials; no legacy storage imported. #110, #118, #124 remain open. See acceptance-results.json for exact route counts.
