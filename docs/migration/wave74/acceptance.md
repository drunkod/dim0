# Wave 74 — local acceptance

Baseline: 19ee7c2b. Production implementation is unchanged from Wave 73. The initial candidate was 47e6c363; the final browser fixture candidate was f01fec80 (tree d4a7a57baa94bf41f762dbc95c6885ee165adecc). The final documentation-only commit records results without changing tested code.

## Qualification

- Complete registered integration command: 306/306 passed (schema 2, server 298, MCP 6); no failures, cancellations or skips. Tested 47e6c363; integration inputs verified identical at f01fec80. Clean frontend typecheck exited 0 with Node 22.23.2 and Tiptap React 3.22.4.
- Helium browser command exited 0 with WAVE74_NESTED_REVISION_PASS on f01fec80. Evidence files record the synthetic disposable board, original parent and child IDs, restored version 3, decline without write, confirmation, exact payload, HTTP replay, original nested path after reload, zero children and unchanged sibling. A separate changed-parent scenario returned 409, preserved the parent edit, left the child absent and left inventory unchanged.
- The model provider was scripted, not live. The actual native application, HTTP adapter and Jazz service performed restoration and persistence. Independent external MCP readback and native/MCP receipt replay remain unqualified: the existing fixture would require creating a grant, which was not authorized. No new grants were created by the new browser rehearsal.
- Initial ten parallel exact-copy Codex Luna-low executors and three corrective executors exited 0; 15 file outputs verified by SHA-256, representing 12 unique paths. The original implementation specifications and corrective handoffs are retained in this directory.

## Fixture corrections

The first three browser attempts did not complete the entire journey. They exposed test assumptions, not a confirmed production service failure: (1) the denial response is normalized; (2) intermediate ancestors are presented in a collapsed breadcrumb menu; (3) after navigation the synthetic model key must be configured again through the settings UI. Each was corrected in the test fixture only, requiring additional browser builds. No application behavior, permission, credential or security setting was changed. The fourth attempt completed both positive and conflict scenarios. The integration suite was not repeated for test-only browser corrections because its inputs and production code were byte-identical.

## Outstanding boundaries

- #131: independently authorized MCP Viewer readback and native/MCP cross-adapter receipt replay remain outstanding.
- #134: existing crashed-stream regression passes. Durable exact worker-incarnation termination attestation is missing; leave unresolved leases and cleanup fence intact. No production deletion enabled.
- #130: existing Wave 72 toolbar/transaction evidence retained; independent external MCP quota, mixed-client and real Stripe qualification remain outstanding. Prior stopped external dispatch preserved.
- #129: live newsletter and Mapify depend on authorized provider configuration.
- Delivery remains local only. Remote queue verified read-only: #216 76/76; #217 71/71 on stacked base; #218 70/71 at c8223e22, with three-fixture migration correction preserved separately at b5910696. Original Wave 71–73 local heads preserved. No push, merge, remote issue change, real billing or customer access, real deletion, new grants or permission changes.

## Reproduction and evidence

See release-plan.md, 131-independent-reader.md, 134-stream-evidence.md, 134-stream-decision.md, 130-quota-evidence.md and the evidence/ directory. The Helium fixture command is `pnpm --filter @patchboard/web exec node test/native-persistent-text-catalog-proof.mjs --narrow-chrome --wave74-nested-revision --helium`. Full integration and browser tree identifiers are recorded in evidence/integration-result.json.
