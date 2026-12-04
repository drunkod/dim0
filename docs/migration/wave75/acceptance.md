# Wave 75 local qualification and hand-in

Baseline e9ad087a. Implementation ae2e6743, tree 0d066c2177d96d364806eea54ad11a1cb207f339. Corrected and browser-qualified source e58c0410, tree 5aa267dedde07ad5ab297ddd2a9b28703575013c.

## Work and evidence

- Ten original isolated exact-copy Luna-low executors; two corrective executors. 12 successful exits, 24 verified output instances, 19 distinct final paths. Original and corrective manifests are retained under handoffs/. The final manifest verifies each latest path.
- Full required integration suite at ae2e6743: schema 2/2, server 302/302, MCP 6/6; total 310/310, exit 0. Server and package integration inputs verified identical at e58c0410. No second full integration run on the changed frontend tree is claimed.
- Initial full frontend app and server typechecks passed. Final full frontend app typecheck, targeted ESLint and 34/34 focused frontend tests passed. Four focused server contract tests passed. Existing test environment emitted React act warnings.
- Initial targeted lint identified mixed hook/component exports; first Helium attempt passed the board managed turn but the global catalog assertion ran before discovery completed. Both were corrected by isolated exact-copy packets. Corrected installed Helium browser run on e58c0410 exited 0 with both Wave 75 PASS markers.
- Board auto and unattached global explicit selection use shared account-local preferences. Browser fixture verifies actual unbound server discovery and completion 503 before controlled model transport interception. Newsletter fixture uses displayed article, writable destination, one planning call, cancellation and unavailable no-write checks, actual Jazz diagram commit, lost-response retry and exact replay while model discovery unavailable. No duplicates; unrelated board unchanged. See sanitized fixture result JSONs.
- Controlled catalog/turn responses and newsletter pipeline are not live production inference. The new server port is injectable for local tests only; production binding is absent. No credentials, real customer/billing data, new OAuth grants, security or permission settings changed. The stopped external quota/account-switch dispatch was not repeated.

## Remaining release boundaries

#118: real managed identity-to-entitlement adapter, authorized metering/plan gating, provider routing and live managed validation, streaming and managed vision are still outstanding. Do not bind the legacy service by fabricating a signed-in identity. Before enabling managed inference or combining this candidate with opt-in account-deletion drain, explicitly qualify managed native-work lease settlement: current generic ingress intentionally retains unknown outcomes (including 503); the known no-provider completion rejection also returns 503, so with deletion-drain tracking enabled a direct completion probe can conservatively retain a lease despite no provider dispatch. Do not broadly settle 503 responses or enable either production feature as a shortcut.

#129: live newsletter/Mapify provider acceptance remains outstanding. #131/#130: independent authorized MCP restoration, quota and mixed-client/Stripe qualification remain outstanding. #134: trusted worker stream-termination evidence remains outstanding. These require their own authorized evidence, not another controlled rerun.

Read-only hosted comparison in this turn: 23 open issues; main local tracking ref 18fadff1. #216 at 97cc3c6b is draft, 76/76; #217 at e7326d46 is draft, 71/71, stacked on #216; #218 at c8223e22 is draft, 70/71, stacked on #217. Migration fixture correction b5910696 remains independently publishable. Preserve Wave 74 evidence 306/306 and passing nested restoration; publication order #216 -> #217 -> #218, separate approval required. No push, merge, issue close, production settings change or remote modification.
