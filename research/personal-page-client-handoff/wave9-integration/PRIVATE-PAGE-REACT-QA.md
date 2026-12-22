# PrivatePage: focused React verification

Exact test base: `6e8122c5bb9dd30f0cfe5f01e1af594c6b95a0ef`.
In the disposable WebUI copy, install existing dependencies from the frozen
npm lockfile. Apply [the presenter patch](WAVE9-PERSONAL-PAGE-PROJECTION.patch),
[the host patch](WAVE9-PRIVATE-PAGE-HOST.patch) and
[the React test patch](WAVE9-PRIVATE-PAGE-REACT-QA.patch). Then run from `webui`:

    ./node_modules/.bin/vitest run src/features/board/community-page/{community-page-surface-personal.test.tsx,jazz-personal-page.test.ts,participant-page.test.tsx,schedule-display.test.tsx,personal-layout.test.ts}

Observed: **27/27 tests across five suites**, including all five actual React
host tests. The host tests used the existing CanvasProvider, confirmed
projection, schedule and ParticipantPage with an injected synthetic source.
They exercise default local controls, private Full Page versus Applet/shared,
a shared schedule update, A → B → A, late callbacks, neutral state on
detach and a new authority revision. No browser, Jazz, MCP routing or
OAuth Disconnect was run.

Cloud Node 24.24.0, Vitest 4.1.11, configured jsdom environment. Node 24 is
outside the WebUI manifest's declared Node 20/22 range; this result is not a
claim about those runtimes. jsdom logged its usual no-canvas-context warning;
no extra canvas dependency was installed. Both lockfiles were unmodified.
No CI or production changes.

- React test source SHA-256: `bba4d20344b381aa438ea27a24eb36d56e2766cf07fd08521078e35a97f83905`
- React test patch SHA-256: `1909f00a8759762f29f8e0b34b98d06a16b73e8fb306c001711f56b620992ae6`
- WebUI npm lock SHA-256: `5986ad4b32ac040ceb1bcfe05e4093bcad04b3114500e2940f2c546804e4591f`
