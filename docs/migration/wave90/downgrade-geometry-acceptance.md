# Wave 90 — Viewer downgrade and incompatible geometry (#113)

Pinned parent: c5da1183349a44aff9c3e05f10d2876a7772832c. [Issue #113](https://github.com/drunkod/dim0/issues/113); [Wave 89 acceptance](../wave89/acceptance.md).

CodeGraph and source inspection established the offline reader, verified role replay, and geometry admission path. The two architect-authored final test files were reproduced by two isolated gpt-6-luna low workspace-write executors. Independent inventory, exact hash and byte checks passed; both exit codes 0.

Real disposable independent Owner creates board and invites persistent actor as Editor. Three title-bearing saves while offline survive restart. Owner uses actual versioned members/role endpoint to assign Viewer. On reconnect all three original rows remain unchanged except conflict state, no canvas mutation attempts, canonical version 1, all original text recoverable and no editing controls. Second cold restart retains exact conflict rows. Independent Owner session verifies canonical state, not independent MCP.

Second disposable board: before any draft, a second offline tab opens an eligible move editor (40,40), changes X to 95. First tab saves three title-bearing drafts, fresh geometry controls absent. Stale second tab actually submits geometry; application rejects it, retains typed 95 and displays original-position-unchanged error. Both tabs read identical three pending rows and canonical note unchanged. Cold restart and real first acknowledgement loss then exact replay before successors; three original IDs, versions 2/3/4, no geometry or unexpected writes, final empty queue. Mixed geometry/text sequence remains unsupported; no production-code changes.

Two installed Helium journeys passed, exit 0. No full integration suite rerun, independent MCP or stale conflict-review confirmation tested. Evidence and SHA-256 manifests in evidence/ and handoffs/. Original logs/screenshots: /Users/test/work/wave90-viewer-geometry-j6v2a6md.
