# Native Jazz live-model acceptance — outstanding gate

Tracking [#59](https://github.com/drunkod/dim0/issues/59) and [#57](https://github.com/drunkod/dim0/issues/57). **Blocked: no configured authorized provider in the inspected disposable app.** Do not close either issue based on the source inventory or scripted-provider acceptance.

Wave103 inspected actual installed Helium Model settings in a newly signed-in disposable account on the Wave102 candidate 9b917c99 plus the new Wave103 folder-body work. Both named shell variables OPENAI_API_KEY and OPENROUTER_API_KEY were absent (presence only). The disposable UI showed:
- OpenAI: no model ID and no API key.
- OpenRouter: no model ID and no API key.
- Managed routing: no enabled options, no selected managed model; the UI explicitly reported managed models not available.
- No live inference, no copied/printed credential values, no production account or unrelated browser profile inspected. The fixture restricts external networking; do not remove its isolation to claim a live test.

Readiness evidence is local to the authorized MacBook, `~/work/wave103-0xy04wls/helium/diagnostics/wave103-provider-readiness.json`, SHA-256 `f09a32bf9759ad7cfc44f9381bce2cabb6eccab13e5be290db679229e722e736`. Probe verified only current disposable readiness, not global provider availability. No new provider keys or service configuration supplied. The observation is a blocked gate, not a model failure.

## Exact remaining acceptance when a provider is explicitly authorized

1. Use a disposable signed-in native Jazz board with normal authorized network access. Select an actually available OpenAI/OpenRouter model and provide an authorized key in Model settings, or select an entitled managed model. Keep keys out of tool arguments, logs and evidence. Do not copy private credentials from other profiles or enable an unavailable service.
2. Seed one ordinary note; record board ID, note ID, original body, version and authenticated account writer. Separately sign in a Viewer, join through a scoped invitation and establish an independent board:read MCP OAuth grant. Record its initial get_canvas_entity result.
3. In the actual native composer, request a single body edit to that exact note with a unique synthetic sentinel, not a new note. Use the existing model provider path and native edit_note tool; observe the real tool result. If confirmation is requested, allow only that bounded edit. Do not intercept or script the provider response. If the model does not make the edit, report what happened rather than manually writing the sentinel.
4. Reload the native board and independently read the same note using get_canvas_entity and list_canvas_entities over the Viewer grant. Assert same board ID, note ID, exact body, correct account writer, original version + 1 and unchanged unrelated entities. Verify Viewer cannot mutate. Record redacted evidence and provider/model identifier only, never key or authorization token.
5. Link the exact source SHA, run conditions and actual result to #59/#57. This proves one live edit/readback, not the complete capability inventory or every provider/profile. Keep other outstanding boundaries tracked independently.

Prior [Wave93](https://github.com/drunkod/dim0/blob/bd7aff63/docs/migration/wave93/acceptance.md), [Wave96](https://github.com/drunkod/dim0/blob/bd7aff63/docs/migration/wave96/acceptance.md), [Wave95](https://github.com/drunkod/dim0/blob/bd7aff63/docs/migration/wave95/acceptance.md) and [Wave101](https://github.com/drunkod/dim0/blob/bd7aff63/docs/migration/wave101/acceptance.md) demonstrate bounded real Jazz/independent reader behavior with controlled providers. They do not replace this live inference gate.
