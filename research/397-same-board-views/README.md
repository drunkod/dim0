# #397 · Same-board Canvas / Page / Blocks (research only)

This fixture demonstrates three presentations of one board in a mounted React/jsdom shell. It is not a DIM0 route, toolbar change, production Canvas, publishing feature, or dependency proposal.

## Reproduce

Use Node 24 (verified: 24.24.0) and a disposable checkout of `8105f4fe0f640b93dfc1215a1a386b18d133e877`. Install only the repository's existing locked WebUI and Patchboard workspace dependencies. The fixture uses the existing React, jsdom, Testing Library, esbuild, Zod, tsx, Jazz Tools and Jazz schema. It does not need a browser, network service, real account, or WebUI build. A writable `/tmp` is needed for an isolated SQLite store, which the fixture deletes on normal exit.

```bash
repo=/absolute/path/to/disposable-dim0
DIM_REPO="$repo" node --import "$repo/integrations/patchboard/apps/server/node_modules/tsx/dist/loader.mjs" /absolute/path/to/page-blocks.cjs
```

The script verifies the Git blobs of the toolbar source (labels), real Jazz canvas API client, canonical role/entity service, and versioned note-patch service. For source provenance, the one executed run used those exact main blobs in a cached checkout at `1e9103732c42047ac99ee510ffe06f02184111b4`: four unrelated changed source paths are explicitly listed in the fixture; the HTTP router and offline reparent code were never invoked. The clean main checkout satisfies the same source guard; a separate clean-main execution was not performed. Script SHA-256: `69d239d9cadce702276eadfd776763f4a84ada94bd20ada5fe248c82870c0098`.

## What the proof says

One combined run with six assertion groups passed (10 GET calls and one POST through an in-process Fetch adapter). Switching Canvas → Page → Blocks → Canvas keeps the fixture editor mounted and its unsaved text untouched. Stable block IDs `A-summary`, `B`, `A-detail` refer to two canonical entities. Reordering by block ID and persisting independent actor/board preferences changes only local browser storage. The shell's OFF mode ignores stored Page preferences and uses the old labels read from toolbar source. No native client was mounted.

An explicit Owner title edit uses the actual versioned Jazz service in a disposable SQLite database: one CAS from v7 to v8, one receipt and one event. Both A projections show the same new canonical title after an **explicit fixture refresh**. B, A's body, geometry, shared list order and memberships are unchanged. The Viewer fixture does not offer a reorder control. The synthesised transport does not establish HTTP, login, browser-profile, auth policy, product toolbar OFF, SSE/background delivery, Mac, or recovery after editor unmount. No product file, configuration or main branch change is implied.
