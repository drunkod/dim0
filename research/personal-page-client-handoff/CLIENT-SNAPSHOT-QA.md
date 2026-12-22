# Personal Page: preserve the last confirmed revision across reads

This follow-up is for the isolated #428 research client. Its parent is
`37578a73715cba71adf4e67ee80347d9a8832032`; DIM0 base is
`8105f4fe0f640b93dfc1215a1a386b18d133e877`. It is not the lost candidate.

Two ordinary client failures were reproduced against the exact parent:
- A valid changed Save receipt at revision 1 followed by an own read still
  at revision 0 left Save enabled on that old revision.
- Reconnecting on the same live binding accepted different rules at a
  revision already observed before the disconnect.

The bridge now uses the greater of the validated receipt revision and last
accepted read revision as a lower bound for reads. It compares equal-version
rules against the last actual read on the same live binding. Reconnect clears
the visible snapshot, but preserves that private comparison on the binding.
A new binding does not inherit it. No snapshot is synthesized from a receipt,
and a confirmed write is not replayed because a read is stale. An authoritative
read can resume Save after a wake or explicit refresh. This is in-memory
client behavior, not persistence across reloads or a native delivery guarantee.

Run from the root of this archived branch with the existing Node runtime:

    node --test research/personal-page-sprint/page-jazz-v2-client.test.mjs research/personal-page-client-handoff/CLIENT-SNAPSHOT-QA.test.mjs

Independent regression: exact parent 3/5 with the intended failures;
candidate 5/5. Existing bridge suite: 15/15 on both. Client SHA-256:
`3d8b7a2f2d63d3efa1eb4a83ce8ac4a8767bb548c38aa560ac21c20fbd4947d4`.

Separate checks on the **prior** mounted fixture (HTML SHA-256
`e7f8881e6b8aaa1e1433545bebff03f404c1747800c1ca078dcd0196c042bca6`):
cloud Chrome reopened a new tab after closing the original, retaining distinct
Viewer A rules on both synthetic boards without changing the displayed queues
or Applets (2/2). A separate Node VM quota test observed one receipt only after
storage recovered and the user explicitly retried the same request (3/3).
Neither run exercised this new bridge change in Chrome or mounted native
Jazz, OAuth, or Wave 9.
