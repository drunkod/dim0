# #393: one explicit form, research fixture only

Use a disposable checkout of 8105f4fe0f640b93dfc1215a1a386b18d133e877 with this directory copied into it, Node 24, the locked webui npm dependencies, the locked Patchboard server/QA dependencies (including Better Auth's migration CLI), Chromium and curl. Then run:

    QA_CHROME=/path/to/chromium bash research/393-explicit-applet/run.sh

WebUI dependency resolution for the existing Patchboard web auth client also requires its normal better-auth/client and passkey browser dependencies. The optional QA_EFFECT_PACKAGE points to an already installed, exactly 4.2.0 Effect package; otherwise the fixture installs exactly that package into its private temp directory. Existing Jazz/Effect backend pins stay unchanged. No real accounts, browser profiles, external model, CI or deployment. The fixture starts/cleans a private loopback server and has no access to the owner's data.

The fixture obtains a real board-scoped OAuth grant with the existing positive discovery/PKCE consent flow adapted from private-oauth-mcp-proof.mjs. A single write_note creates an ordinary compiler-validated Applet. This lab explicitly selects an island only for one exact approved JSX literal after retrieving the saved entity; the source itself does not gain a runtime marker or new capabilities. The research shell uses the actual useStopCanvasGesture and Jazz state client, not the complete production canvas. Its Effect UI form handles draft changes locally; one unforced button click commits the fixed saved field. A Viewer in a second passkey profile reads the saved value after reopening.

This is not a shipping opt-in or an authoring API. Before shipping, agree on a typed fixed-form opt-in in both validators, mount it in the true Applet view, and test the full shell. Keep existing Applets on React, and forbid arbitrary supplied handlers/actions. This fixture uses one initial v0 snapshot for one save: not qualification for concurrent edits, polling, retries or production grants. The prior dim0-shared-applet-ui-proof.mjs REST counter control remains separate; it is not proof of pointer or MCP.
