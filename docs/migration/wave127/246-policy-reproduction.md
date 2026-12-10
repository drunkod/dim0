# #246 hosted policy timeout: exact-head reproduction

Candidate 99434f40cffc1c8677c36b1bf4eb376fa8b11ade, [PR #246](https://github.com/drunkod/dim0/pull/246). [Failed hosted job](https://github.com/drunkod/dim0/actions/runs/47607488318/job/145949327542). The full job log was recovered with the GitHub Actions job log endpoint even while the parent workflow remained queued. Run pnpm verify ended in the web Vitest phase. Guest policy case timed out at 5003 ms (configured 5000); private case passed at 1762 ms, remaining 17 tests passed. No policy assertion failure is reported. The actual stalled operation is not established by the log.

Temporarily checked out the exact candidate revision in the clean central integration checkout, reused its existing local dependency installation (Node 26.11.1; Vitest 5.0.2), then restored the Wave126 revision. The isolated unchanged test passed both cases, guest 1656 ms, private 1581 ms. A disposable instrumented copy of the exact test retained every assertion and the original timeout; deleted after successful execution. Observed timings in milliseconds:

| Principal set | Startup | Seed | Assertions | Shutdown |
| --- | ---: | ---: | ---: | ---: |
| Guest policy | 697 | 609 | 93 | 77 |
| Private policy | 690 | 592 | 89 | 77 |

Both instrumented tests passed. Full original web Vitest suite on the exact candidate then passed 18/18 in four files; guest 1693 ms, private 1615 ms. No checkout modification survived the reproduction. The local platform is not the GitHub Linux runner and these results do not prove the hosted failure is resolved. No test timeout, policy, assertion, workflow or candidate source changed.
