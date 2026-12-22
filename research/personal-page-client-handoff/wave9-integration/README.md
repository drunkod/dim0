# Wave 9: candidate for private schedule presentation

Target tree: [Wave 9 plus official-rank fix](https://github.com/drunkod/dim0/commit/a4c7fa619a1dc57ca89f47cc280db072119b9e08).
This is a handoff for a future integration branch, not a mounted feature or
the lost candidate. Apply only to a disposable checkout of that exact tree:

    git apply --check /path/to/WAVE9-PERSONAL-PAGE-PROJECTION.patch
    git apply /path/to/WAVE9-PERSONAL-PAGE-PROJECTION.patch

The additive patch introduces a pure presenter and a focused test. It applies
the already admitted snapshot only to the same active private full-Page bind.
It strips description text only for a timed schedule block with one trusted
marker for the exact block ID, entity ID and shared revision. This protects
free-form content that might contain the required meeting place. Missing,
duplicate or stale markers leave it as it is. This is a presentation preference,
not a visibility or authorization policy. It preserves shared time, IDs, rank,
order and Applet. Legacy Wave 9 localStorage `hideDetails`/reverse is not used.
`meetingPlace` is deliberately not placed until a typed location exists.

Later mount only in `PrivatePage`, not the shared projection or Applet.
Still needed: a trusted composition producer that reissues the marker after
shared edits, canonical Page binding, the verified server port and the
native Jazz/OAuth runner including Disconnect. Do not map the local root ID
to a canonical Page by assumption, or infer markers from text. The verified
client bridge in #428 remains the snapshot/retry boundary.

Independent cloud Node 24 verification: 6/6 assertions using exact Wave 9
`schedule.ts` (Vitest-format tests with imports resolved to Node in memory).
Both deliberate negative controls failed as expected, 5/6 each: a no-op
implementation and removal of the marker gate. Full Vitest/TypeScript build,
native Jazz/OAuth and browser integration were not run.

- Presenter SHA-256: `38a66c22d34c051d6d5398f7b851cea45ed7f6a0cd065599e8a536ffdff6e1bd`
- Tests SHA-256: `00aa4941db899ee9ed3ca7185462bfcd2b0a5b7f9cd0f949914468d393d73289`
- Patch SHA-256: `37808c62fd2a34262b2b6898415c8a893e9f9514286850dac23cfd1cbe87261c`
