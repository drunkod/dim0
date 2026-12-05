# Wave 80 local qualification — partial, not publication-ready

Contract: [contract.md](contract.md); [issue #60](https://github.com/drunkod/dim0/issues/60); [delivery tree reconciliation](release-queue.md). Baseline 3afaf5b626452ef53d8d3a28e15399e1bff285cc. All work local and disposable; no actual merge, push, issue closure, permission/configuration change, new external grant, customer data, real billing or real deletion.

## Implementation and executor evidence

- Nine original packets independently verified. Packet 04 localization refused workspace operations twice (unchanged retry); both reported exit 0 but neither produced the expected file. It was stopped, not bypassed. The existing RU dictionary is byte-identical to baseline. The Russian acceptance assertion remains failing; the M0 milestone is incomplete.
- Three corrective exact-copy packets verified: frontend Testing Library query types, browser bounds polling during drawer animation, and canonical snapshot readback for the manual note title. No runtime edits after initial source 8a4b90651278bd1858b60fa01a9dd14ab0a1abd0.
- 14 launches including one retry; 12 verified executions, 17 verified output instances, 14 distinct final paths. [Manifests and verification](evidence/verified-workers.json), [localization blocker](evidence/blocked-localization.json).
- VITE_SASHAI_MCP_OBSERVE is strictly opt-in, default off. Explicit local mode scoped to subject/account/board, normal draft/history preserved, all three submit entry points share guard. Model-dependent selection and diagram actions guarded, non-model editing remains independent. No live activity claim, external connection, or server activity endpoint.
- Activity prototype is test-only, not production M1. Overlap, exact handles, stale/uncertain, bounded storage, epoch/sequence, and non-authoritative telemetry failures verified 4/4. [Fixture evidence](evidence/local-activity-tracker.json).

## Exact source and test results

| Scope | Revision | Result |
| --- | --- | --- |
| Initial implementation | 8a4b90651278bd1858b60fa01a9dd14ab0a1abd0 | verified source, RU omitted |
| Focused frontend | eea21c4aec77a0cf1572b60ca3702ebb9abd780b | 111/112; RU selector assertion fails |
| Application TypeScript and targeted ESLint | eea21c4aec77a0cf1572b60ca3702ebb9abd780b | passed |
| Required integration | 69d0335444f5714507170d1dccd849f72f47a946 | schema 2/2; server 331/331; MCP 6/6; total 339/339 |
| Final browser candidate | 1b2624728f8ae1f8c6efa51b956fadcbc8f9e83c | tree e7bc964dd2b446216338ab8163d17564f3476e58 |
| Reconciled delivery migrations | tree 3e9c6ba6bc93fc26e71ffd7ce040f7879c14a271 | exact export, 3/3 |

The first integration run had a pre-existing worker barrier timeout (329/331 server, MCP stage not reached); isolated unchanged rerun passed the full suite. Final browser correction changed only the browser helper and documentation, not integration inputs. [Qualification record](evidence/qualification-base.json). [Migration evidence](evidence/reconciled-migrations.json). No hosted CI or publishing success claimed.

## Browser qualification

- Installed Helium final candidate: English 1440x900 and 430x756 both passed. Real compact/drawer submit paths blocked; zero model calls during observation, draft and authoritative history unchanged, keyboard focus, selector/composer bounds and non-overlap assertions passed; one controlled model request after return per case. Unavailable native chat and busy switching correctly distinguished. Manual native note created at v1 and title committed at v2 under same disposable owner, no inference or transcript mutation. Reload reset mode to embedded without model call; authoritative history unchanged. Three controlled calls total (seed plus two resumed submissions); no live provider or external MCP activity or status requests.
- The initial browser attempt stopped at a mid-animation drawer geometry check; the second stopped on premature dereference of an optional note label. Corrections retained the original bounds, note identity/version/writer/title and unchanged-transcript assertions. The third run passed both English cases and reload, then failed at the missing Russian desktop selector; Russian mobile not reached. Overall browser exit remains nonzero, no all-language acceptance claimed. Five screenshots retained in scratch; exact evidence hashes in [browser qualification](evidence/browser-qualification.json).

## Outstanding delivery gates

Packet 04 Russian localization must be resolved through authorized executor workflow before both RU viewports and all frontend assertions can pass. M1 actual admitted external MCP callbacks, activity endpoint and independent external-client proof remain unimplemented/unverified. Flag remains off by default. Local changes are not release approval. Queue #216 -> #217 -> #218 has no simulated file conflicts; hosted checks remain 76/76, 71/71 and 70/71, correction b5910696 local only. Publication requires separate explicit approval. All 23 open issues remain open.
