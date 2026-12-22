# Personal Page sprint fixture

This standalone research prototype is based on DIM0 commit
`8105f4fe0f640b93dfc1215a1a386b18d133e877`, tree
`9fa3b057e9859aadd01583130a1044841ebcf76a`. It is independent of
`1170f5dd → 2893ba4 → 085dcb19`, not a recovery or replacement release.
The patch only adds files under this research directory. No production files or routes change.

Run with an existing Node 24 installation (built-in SQLite, no dependencies):

    node --test research/personal-page-sprint/prototype.test.mjs
    node research/personal-page-sprint/server.mjs

Open the printed loopback address in three separate test browser profiles and
choose A, B and Organizer, respectively. A can reverse only her display order.
Organizer can append a shared entry; every displayed row retains its shared
queue number even in the reversed personal layout. The synthetic Applet is
visible but is not connected to the Page preference. Stop the fixture with
Ctrl-C to dispose of its temporary database. The automated test explicitly
reopens the same database after stopping the server to check durability.

Identity selection intentionally represents **provisioned synthetic test
sessions**, not login, OAuth or secure identity verification. Do not expose
this server beyond loopback. The fixture models a distinct proposed
`page:personalize` scope and explicit consent independently of `board:write`.
It resolves the personal write tuple on the server, applies versioned CAS,
and signals personal events only to that subject. A separate Organizer write
appends to the canonical fixture queue; its shared event is received by all
three simulated users. The recap result uses a separate ordinary HTTP read,
with an entitled positive control, not a check for missing text in the UI.

Automated coverage: HTTP Page assets, isolated fixture consent/scope guards,
personal CAS and stale conflict, A-only event, B/Applet stability, shared
attachment-free append with preserved queue IDs/order, recap admission, and
SQLite restart persistence. The browser UI was not manually driven in this
run. The simulated Applet does not verify actual DIM0 Applet behavior.

Not tested: DIM0 mounting and routing, existing Jazz account/board
authority, OAuth issuing/consent/revocation, native editor blur and draft
preservation, production SSE/reconnect, real Applet, or native authorized
recap. Those remain separate acceptance gates. Do not copy fixture SQLite
tables, session selection, or the standalone event stream into production.
