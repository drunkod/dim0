# #268 — opt-in private Mac analyzer fixture

This is a private synthetic prototype, not a production feature. Do not deploy it on a shared server. #269 decides production policy. Results are published through the canonical Jazz analyzer store; the Mac working directory is temporary and never serves report downloads.

References: [#268](https://github.com/drunkod/dim0/issues/268), [#269](https://github.com/drunkod/dim0/issues/269), [#57](https://github.com/drunkod/dim0/issues/57), [#120](https://github.com/drunkod/dim0/issues/120). Original Dim0 base: 4e26f9b7b7804a2b28f6e07d8e663093e637cbf1; authorized upstream source revision dc63c2a00199b90820018b5ba90b00961004a02a.

## Prerequisites

Use the existing private, disposable Jazz fixture with the 38 cards and native Sheet. The server and frontend must bind to loopback only. No real data, real accounts, external provider, Daytona, OCI, Docker or Colima. Use the already qualified macOS Python executable and its approved Nix-store dependency closure. macOS must provide sandbox-exec. This patch does not provision Python, Nix or a board, and does not distribute upstream analyzer source or input data.

Provision an external, operator-controlled, private directory (mode 0700) containing:
- source/portable.py and the three files under source/scripts/ listed in the runner's HASHES. Obtain them from the authorized Portable Pipeline 0.1 build; the wrapper verifies the exact source SHA-256 manifest.
- synthetic-prepared/ and prepared-manifest.json: the same approved synthetic fixture with its exact file hashes and nanosecond mtimes. The runner checks the raw manifest digest as well as each file and copied mtime.
- python-closure.txt: the approved local interpreter's dependency closure, one existing /nix/store directory per line.
- runs/ is created by the runner. Do not reuse a production or shared directory.

The approved Prepared manifest SHA-256 for the previously qualified local fixture is 48f6965db21f1dfe74e69ed3822fe5a590864ecab3970062ecb8409013303aad. It identifies the local fixture, not the unavailable upstream cloud Prepared input. The original source SHA-256 values are in scripts/portable-mac-runner.py. No absolute host paths are embedded in the code.

## Explicit deployment configuration

The private server uses its ordinary authenticated session, private Jazz root and development settings. In addition set all of the following from the trusted operator environment:
- DIM0_268_PORTABLE_ENABLE=1
- DIM0_268_PORTABLE_BOARD_ID: UUID of exactly the approved private synthetic board.
- DIM0_268_PORTABLE_SHEET_ID: UUID of its native status Sheet.
- DIM0_268_PORTABLE_ROOT: absolute external fixture directory described above.
- DIM0_268_PORTABLE_PYTHON: absolute approved local Python executable.
- DIM0_268_PORTABLE_STORE: the same absolute isolated store path as PATCHBOARD_PRIVATE_ROOT.
- DIM0_268_PORTABLE_MANIFEST_SHA256: approved Prepared manifest digest.
- PATCHBOARD_PRIVATE_DEV=1 and PATCHBOARD_PRIVATE_ORIGIN: exact loopback frontend origin (http://localhost or http://127.0.0.1 with the selected port).

At frontend build time set VITE_DIM0_268_PORTABLE_BOARD_ID and VITE_DIM0_268_PORTABLE_ORIGIN to the identical board UUID and loopback origin. Leave the feature variables unset everywhere else. A missing or mismatched server config disables the fixture. The frontend dispatcher is deliberately not an LLM: it recognizes only Demo (also Russian demo) and Prepared and calls the existing code_interpreter tool with the corresponding fixed command. The ordinary confirmation dialog must return Allow once; no authorization/run POST is sent before that choice. The server consumes a board/account/run/mode-bound short-lived ticket and never executes client-supplied Python or shell.

Run via the repository's existing private development startup/build procedure, using the authorized fixture, external source and installed dependencies. Do not attach this opt-in configuration to a production deployment.

## Acceptance and integration boundary

Choose Demo and Prepared in the native chat. Verify one consent, one execution, three original downloads, byte equality, report-only retained output directory, unchanged 38 cards and links; Viewer can run and download without ordinary edit permission. Owner/Editor keep existing Sheet CAS permissions. The private fixture report route serves attachment/octet-stream, not active HTML. The normal interpreter outside the configured fixture must stay unchanged. No general file upload, new public API or MCP tool.

The qualified runner's original isolation profile and resource/time limits are retained. The wrapper captures each allowed file before deleting the input workspace. The server verifies each byte sequence and commits all three artifacts and run metadata atomically in Jazz before returning success and removes its staging directory. The report route uses canonical run IDs and Jazz only. A committed request replays without another execution or Sheet write. An interruption before acknowledged publication is not exactly-once; do not automatically retry uncertain runs. Forced process termination cleanup and production admission remain separate gates.
