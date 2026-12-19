# DIM0 #399: opt-in ride-card research fixture

Against base 8105f4fe0f640b93dfc1215a1a386b18d133e877 (tree 9fa3b057e9859aadd01583130a1044841ebcf76a), run in a disposable checkout with Node 24, locked Patchboard server/QA and WebUI dependencies (including Better Auth's migration tool, native Jazz/SQLite packages, esbuild and Playwright), built private web dist directory and a Chromium executable:

    REPO=/path/to/disposable/dim0 QA_CHROME=/path/to/chromium bash run.sh

run.sh temporarily mounts the static research page in that checkout’s private web dist, starts a fresh loopback-only private Jazz/SQLite server on a random port, registers new fake users with virtual authenticators, and cleans up its own temporary server/DB and web directory. View imports the same-origin authenticated production register/session, subscribeJazzCanvas and patchJazzCanvasMarkdown clients. The UI renders strict plain-text ride Markdown and never writes when a view or layout changes. Two independent browser processes test the same canonical record. No external traffic or maps are required. No runtime secrets are included in the output.

Verified on Chromium 158.0.8127.0 / Node 24: ordinary v1 seed → v2 after one explicit Owner write; Member (real Viewer) receives authorized SSE on the original document. Board/Organizer/Member view switches do not write. The Member's personal route-first preference persists after reload; Organizer stays details-first and canonical read before/after the layout switch is exactly equal. No Viewer write attempt.

This tests a mounted research UI, not native production BoardView, full PWA, deployed UI, installed Mac Helium, malformed inputs, conflict UX, account swapping or more general sharing functionality. The only board UI exercised is the fixture’s read-only note presentation. Keep #399 open for application integration.
