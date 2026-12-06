# Wave 119 - live OCR readiness (#124)

Pinned base: 95f9476f912fedeb4365b845c91fa23ae79fd260 (PR #244).

The authorized MacBook shell was checked for presence (not values) of SASH_AI_MISTRAL_OCR_KEY and DIM0_QA_MISTRAL_OCR_KEY. Both were absent. No live Mistral request was dispatched.

Reuse [Wave 118 acceptance](../wave118/acceptance.md), [Wave 118 machine-readable evidence](../wave118/acceptance-results.json) and [Wave 117 acceptance](../wave117/acceptance.md) for controlled upstream raster import, actual page-two retrieval, page citations, immutable replay and independent MCP readback. The new Wave119 journey uses the same controlled upstream fixture for the first conversation; do not claim new installed acceptance unless the actual run passes.

For authorized live qualification, use approved configured Mistral deployment credentials and explicit SASH_AI_LOCAL_MISTRAL_OCR=1, no test-only upstream preload, and the actual image-only PDF picker; verify ordered returned pages, exact page-two retrieval and MCP readback. Do not copy credentials into prompts, evidence, Git or browser storage. No claim about provider entitlement, production metering or live inference. #124 remains open.
