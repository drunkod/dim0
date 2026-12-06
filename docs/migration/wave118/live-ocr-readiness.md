# Wave 118 - live OCR readiness (#124)

Pinned base: 0878d7781b3baf8e3d8e62041aad35ad8bdd9891 (PR #243).

The MacBook shell was checked for the presence (not values) of the two authorized configuration variables: SASH_AI_MISTRAL_OCR_KEY and DIM0_QA_MISTRAL_OCR_KEY. Both were absent. No live Mistral request was dispatched; do not claim live OCR qualification or fabricate a provider response.

Reuse the exact [Wave 117 acceptance](../wave117/acceptance.md) and [machine-readable evidence](../wave117/acceptance-results.json) for controlled upstream raster import, actual source-page citations, lost adoption acknowledgement, exact replay and independent read-only MCP citation. Wave 118's one shared Helium journey additionally retains the original local transcript and verifies the canonical private follow-up; it uses the same explicit test-only controlled OCR preload, not live inference.

For a separate authorized live check, configure the deployment-funded local parser only with the approved Mistral key and explicit SASH_AI_LOCAL_MISTRAL_OCR=1, use the actual raster picker with no controlled upstream preload, and compare the real returned ordered page markdown and citations. Do not copy credentials into test prompts, evidence, Git or browser storage. The existing server parser route and source-page persistence are not a claim about OCR accuracy, billing or provider entitlement. #124 remains open pending live acceptance.
