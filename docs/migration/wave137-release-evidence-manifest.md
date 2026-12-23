# DIM0 release evidence manifest (proposal)

This document defines a small, manually produced release evidence record for a candidate. It aggregates evidence; it does not run CI, build the app, capture screenshots, or turn missing evidence into a pass.

## Source-grounded scope

At base `c7d041248ba866d0d41d5a1cddde6a44c647f34f`:

- `integrations/patchboard/package.json` declares `verify`: generation and generated-file checks, lint, web tests, integration tests, typecheck, browser E2E, backend-write proof, and demo proof. Its `test:integration` script lists the integration suite; this is the source of the Patchboard workspace command inventory.
- `webui/package.json` separately declares `build`, `type-check`, `lint`, `test:run`, `e2e`, and `e2e:offline`. These are not automatically represented by a passing Patchboard `verify`.
- `.github/workflows/patchboard-jazz.yml` runs `pnpm verify` and generated-schema ancestry checks, plus matrix browser and private OAuth/MCP jobs. The workflow path filters cover selected root WebUI paths and `integrations/patchboard/**`, not every WebUI path or all standalone WebUI scripts. This proposal does not widen triggers or execute the workflow.
- `scripts/verify-dim0-public-release.py` compares the local and served Vite module entry and checks a synthetic invitation redirect. It does not record candidate commit, complete WebUI tree hash, artifact origin, or the test evidence listed below.

These observations describe source declarations only. They are not claims that any command ran or passed for a release candidate.

## Manifest shape

Store one UTF-8 JSON file alongside a release handoff, for example `release-evidence.json`. Values must be copied from observed command output or artifact metadata. Use `null` for unknown values and `not_run` for work not performed; never infer a pass.

```json
{
  "schemaVersion": 1,
  "candidate": {
    "repository": "drunkod/dim0",
    "gitSha": null,
    "webuiTreeSha256": null,
    "artifact": {
      "name": null,
      "sha256": null,
      "origin": null
    }
  },
  "checks": [
    {
      "id": "patchboard.verify",
      "command": "cd integrations/patchboard && pnpm verify",
      "result": "not_run",
      "evidence": null
    },
    {
      "id": "webui.type-check",
      "command": "cd webui && npm run type-check",
      "result": "not_run",
      "evidence": null
    },
    {
      "id": "webui.lint",
      "command": "cd webui && npm run lint",
      "result": "not_run",
      "evidence": null
    },
    {
      "id": "webui.test",
      "command": "cd webui && npm run test:run",
      "result": "not_run",
      "evidence": null
    },
    {
      "id": "webui.e2e",
      "command": "cd webui && npm run e2e",
      "result": "not_run",
      "evidence": null
    },
    {
      "id": "webui.e2e.offline",
      "command": "cd webui && npm run e2e:offline",
      "result": "not_run",
      "evidence": null
    }
  ],
  "screenshots": {
    "status": "not_requested",
    "files": [],
    "evidence": null
  }
}
```

Allowed check results: `passed`, `failed`, `not_run`, `not_applicable`. For `passed` or `failed`, `evidence` must identify a retained log or report and include its SHA-256; a bare status is not evidence. A `not_applicable` entry needs a short reason. Keep screenshot status separate from software checks: `captured`, `not_requested`, `not_run`, or `failed`. Screenshot evidence records filenames and hashes, but must not be used to imply test success.

## Small read-only checker contract

A follow-up local checker can validate this JSON without contacting GitHub, building, launching the application, or inspecting user data:

1. Require schema version 1, repository and a full 40-hex Git SHA.
2. Require the exact check IDs above once each; validate allowed result values and require evidence metadata for passed/failed rows.
3. Validate SHA-256 syntax for the complete WebUI tree, artifact, evidence files, and screenshots when those values are present. Recompute file hashes only for paths explicitly listed in the manifest and reject paths outside the handoff directory.
4. Print an inventory and a separate readiness summary. Readiness is false while any required check is `failed`, `not_run`, or unknown. Do not fetch, execute commands, or change evidence.
5. Treat artifact origin as descriptive metadata (for example a local build directory or a named workflow run and artifact). Do not call it verified unless a recorded digest matches the artifact bytes available to the checker.

The checker must not claim completeness from `pnpm verify` alone: standalone WebUI commands and screenshots remain explicit rows. No checker is added here because there is no existing local release-evidence consumer or safe integration seam at this base; the documented format is the reviewable proposal.
