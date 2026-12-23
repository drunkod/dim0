# Personal Page lifecycle: cutover acceptance checklist

Source baseline: `71931f240bc0b77f8f9a188d652201f72402f6fc`. This is a review record, not runtime configuration, a startup checklist to execute on a live store, or permission to enable anything. **Default: keep the lifecycle and first-create entry absent.** A type check, a shared app ID string, a set of true flags, and separate green component fixtures do not meet the gates below.

## Record the candidate

Record one exact application commit and tree, the dependency lock and generated Jazz schema identity, the isolated runner, and one redacted evidence link per gate. At intake each gate is **unverified**. Evidence applies only to the same candidate and test deployment; note separately any step demonstrated on a prior tree. No account data, credentials, or raw request/receipt content in evidence.

| Gate | Owner | Required evidence on the same isolated candidate |
| --- | --- | --- |
| Dormant startup | Ops and server owners | Stock startup supplies no first-create capability, configures lifetime retirement OFF, and neither advertises nor handles personal Page operations under the test profile's ordinary Board paths. Ordinary Board reads, writes and legacy rank remain unchanged. Candidate routes becoming inactive do not roll back storage. |
| Single lifetime authority | Server owner | Launchers actually provide the **same private Jazz instance and storage** to authenticated canonical resolution, first-create, authorized read/Save and retirement (not separate stores that happen to share an app ID). Record a synthetic lifecycle across restarts using that same store; do not copy credentials or rely on a boolean declaration. Better Auth/lease storage stays separate; its rows are not Jazz state or evidence of commitment. |
| Birth and receipt | Board server owner | Existing authenticated Board dispatcher supplies the actor and live write lease before receipt-aware birth. One request creates one valid canonical config, one active lifetime and one durable receipt in the same native transaction. A lost acknowledgment is reconciled from that same attempt; exact replay does not add a row or restore an old lifetime. A collision, stale completion or unproved result grants no new authority. |
| Retirement coverage | Board server and MCP route owners | Independently enumerate ordinary Board delete, config removal in ordinary and batch mutation paths, and admitted MCP removal routes. Show which paths retire in the same mutation transaction. Prove a lifecycle closure affects only intended board/config rows and leaves unrelated Board/Applet intact. A move, edit or role change must not be mistaken for terminal retirement. Missing coverage remains a blocker, not a feature flag. |
| Existing rows | Server owner and ops | Run a separately authorized **read-only** inventory first on an isolated synthetic pre-feature snapshot. Key by the exact private store and board/config scope. Preserve proven continuous existing lifetimes; report valid missing births for separate review; report retirement candidates only with proven terminal deletion; hold ambiguous, stale or conflicting evidence. Compare repeat results under unchanged snapshot and confirm zero writes. No bulk remediation, migration or reactivation in this gate. |
| Joined acceptance | Ops and client owner | Once an isolated mount is authorized, record that fresh session and canonical Page/lifetime/epoch bind the only permitted operation, with A/B isolation, ordinary Board/Applet unchanged, and coherent behavior after restart. A separate OAuth or browser fixture, a screenshot, or a compiled adapter is not joined evidence. |

## Decision and handoff

- If a gate is missing, keep the relevant capability absent and name the responsible owner and next smallest proof. Do not make capability presence depend on an environment flag alone.
- A complete record may be submitted to the server owner and ops for separate approval of an isolated launch. It **does not** authorize stock startup changes, a production rollout, a data migration/repair, or a rollback after writes.
- On unexpected startup exposure, loss of a durable witness, uncertain restoration, or a Board regression, stop acceptance and retain the evidence. Treat unknown outcomes as unknown; do not retry an uncertain create as a new request.
