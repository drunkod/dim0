# Analyst stand: twelve views

Twelve presentations of one analyst workflow, not twelve independent stores. Run recognition, explicit attachment, the five reports, review and delivery gates share one contract. Export, decision, test packaging and delivery to a customer are always labelled as simulations; the console never writes back to 1C or sends anything.

## Preview

From this directory, run `python3 -m http.server 61056 --bind 127.0.0.1` and open `http://127.0.0.1:61056/`. Static preview is labelled as a fixture. Use `?view=01` through `?view=12` to deep-link a design.

## Approved macOS synthetic analysis

This preview is a separate companion, not a deployment to a shared board. Use the existing trusted Dim0 portable fixture and the same approved Nix Python executable. Pin the already-authorized lexical upstream at the revision verified by the bridge. Do not copy upstream sources, Jazz state, private manifests, or authorizations into Git.

```sh
"$APPROVED_PYTHON" -B mac-bridge.py \
  --fixture "$APPROVED_FIXTURE_ROOT" \
  --runner "$DIM0_CHECKOUT/integrations/patchboard/apps/server/scripts/portable-mac-runner.py" \
  --upstream "$AUTHORIZED_PINNED_UPSTREAM_CHECKOUT" \
  --state "$PRIVATE_RECEIPT_DIRECTORY"
```

Open `http://127.0.0.1:61057/?live=1`. The bridge binds only to loopback, accepts only the two fixed synthetic modes, uses the verified inputs and fixed sandboxed Python scripts, and returns three impact outputs and two lexical BSL outputs. Receipt data stays outside Git. HTML reports are downloaded as original files, not executed inside this console.

## Acceptance

- 12 views open at desktop and mobile widths; switching view does not change run, decision or backend.
- Verify Demo and Prepared both emit five nonempty reports. Attachment is explicit. Reload keeps workflow progress.
- Rejecting blocks collection/testing/delivery. Attaching a different run requires a new decision.
- See [sources](SOURCES.md) for prior Dim0 contracts and design references.
