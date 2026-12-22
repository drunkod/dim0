# Optional host for the verified Personal Page source

Target: shared integration tree `6e8122c5bb9dd30f0cfe5f01e1af594c6b95a0ef`,
a direct child of Wave 9 plus the official-rank fix `a4c7fa61`.
First apply [the presenter patch](WAVE9-PERSONAL-PAGE-PROJECTION.patch),
then `WAVE9-PRIVATE-PAGE-HOST.patch` in the same disposable checkout:

    git apply --check /path/to/WAVE9-PRIVATE-PAGE-HOST.patch
    git apply /path/to/WAVE9-PRIVATE-PAGE-HOST.patch
    PRIVATE_PAGE_SOURCE=webui/src/features/board/community-page/jazz-personal-page-source.ts node --test /path/to/PRIVATE-PAGE-SOURCE-QA.test.mjs

Only native, full, admitted private Page with a schedule consumes the optional
source; Applet and other views do not acquire a personal subscription. With
no injected source the existing Wave 9 local controls remain unchanged.
With opt-in but no verified snapshot, use the unpersonalized shared Page
model, never the old localStorage preferences. This is read-side wiring
only; it does not mount a real provider or a Save endpoint.

The provider must supply confirmed canonical Page/epoch and grant admission
and publish verified reads, not ACKs. It must rotate its opaque authority
revision whenever that authority changes and cause a React rerender. A UI
account/board/root tuple is not proof of canonical Page. The host mints the
subscription bind, drops packets from older subscriptions and clears on
authority rotation or EOF. Wrong-bind packets have no effect on a current,
independently valid snapshot. EOF is unavailable, not proof of OAuth
Disconnect. After EOF a new authority revision must start a fresh provider
binding; ordinary unmount/remount creates a fresh subscription. An
unmarked or stale optional description is unchanged. The trusted marker
producer and native provider are still required.

Applied the patch against the exact surface bytes and checked the two
resulting file digests. The Node 24 resource suite included here passed
5/5, and a separate independent resource suite passed 6/6 with negative
controls. No full React/Vitest, native Jazz/OAuth, browser or device
acceptance is claimed. No changes were made to the shared branch.

- Host SHA-256: `d66b796178fd9befecae7c5a733ad5f3d282cf638a40fc4289354f50a284ee56`
- Resource SHA-256: `90abfcbe99ce3a2254383f3e555f6a697c6e5439a4f5805a00dbfff2e70f6cb6`
- Patch SHA-256: `531056189d94c114a751b415bd1d8f582c16e1323fc8b86f91c9f61f19c39ca2`
