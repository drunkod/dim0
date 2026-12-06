# Wave129: targeted hosted rerun accepted

[PR #246](https://github.com/drunkod/dim0/pull/246), exact head 99434f40cffc1c8677c36b1bf4eb376fa8b11ade, base main. Earlier observation: 65/72 successful with the workflow in progress. Later: 69/72 successful, one failed, two running. Original [workflow 47607488318](https://github.com/drunkod/dim0/actions/runs/47607488318) then completed with conclusion failure and 71/72 successful PR checks. Exactly one failed job: [Jazz build, schema, integration and browser checks, 145949327542](https://github.com/drunkod/dim0/actions/runs/47607488318/job/145949327542).

The integrator verified the exact head, completed state, and unique failed job, then executed:

    gh run rerun 47607488318 -R drunkod/dim0 --job 145949327542

Observed exit 0. A fresh workflow query returned attempt 2, same exact head, queued, no conclusion. No repeated dispatch. This is successful scheduling, not a passed hosted check.

Prior [measured local reproduction](../wave127/246-policy-reproduction.md) and [Wave128 release handoff](../wave128/246-release-handoff.md) remain applicable: original guest policy test timeout 5003 ms against 5000 ms, no failed policy assertion; exact-head local policy 2/2 and full web suite 18/18. No confirmed hosted root cause. No policy, threshold, dependency, or source modification. If attempt 2 actually reproduces the timeout, use its timing/logs to design a targeted fixture correction that preserves every assertion. Do not change the test based solely on the original timeout.

Merge gate: freshly verify all 72 checks on the same exact head, CLEAN state against current main; promote the draft, merge with --match-head-commit, compare fetched main tree to the qualified head, and retarget #247. Stop on any failure, changed head, or unexpected tree.
