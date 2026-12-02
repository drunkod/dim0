# Same-ID Jazz board adoption boundary

This slice adopts one complete, final local canvas snapshot into Jazz under the
same board UUID. The server transaction creates the board, version-1 canvas
entities, and an immutable receipt together. A lost response can be retried with
the exact same request ID, sequence, and fingerprint. Current owner access is
checked before receipt replay. An existing board owned by another account, or
an existing same-owner board without the matching receipt, is never overwritten.

The browser helper is dependency-injected and is not connected to production
board controls. It requires a real exclusive local writer fence, flushes current
persistence before capturing, writes the immutable command to a durable journal
before sending, and retries the same journal command. Registry promotion only
follows server acknowledgment and a local sequence/content equality check. A
newer local tail leaves the original local board and pending journal in place for
explicit reconciliation.

## Preconditions before enabling UI

- Supply a genuine multi-tab exclusive writer fence. A boolean capability flag
  or a single-tab assumption is insufficient.
- Flush and freeze all active local persistence writers while preparing and
  submitting the capture. The production hook currently has no such fence.
- Define the complete asset transfer/reference contract. Asset-backed images
  are rejected by this slice.
- Define the complete document text/page import format. Document payloads are
  rejected because ordinary canvas JSON omits their canonical text rows.
- The server validates folder depth, per-layer folder count, nested Sheet ancestry and link endpoints. Rehearse the full local-to-Jazz conversion in a browser.
- Group and frame-order metadata, local assets, document text and stateful runtime side data require separate migration; unsupported input must not silently disappear.
- The receipt table and generated schema are included. Wire the authenticated route only after the actual durable writer fence and cutover exist.
- Implement atomic local registry cutover and recovery for confirmed receipts.

The existing production Jazz hook and Enable sync flow remain unchanged. This
slice does not claim that edits arriving after the frozen capture are accepted;
such a tail is explicitly blocked for reconciliation.
