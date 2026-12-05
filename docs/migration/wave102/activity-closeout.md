# #60 original two-tool M0/M1 experiment: delivered

Verified main bd7aff63fe1e939ad29f0b6f4763d9bbc6704079 contains PR #225 and #226. [PR #226](https://github.com/drunkod/dim0/pull/226), qualified head d8b9f9da5e6d41a5554e8259b864d1c9d7dfb097, 72/72 hosted checks successful, merge d8b4624af9c71bd1ad423d565680e9bb37a1984f. [Dedicated hosted disconnect/drain/reconnect job SUCCESS](https://github.com/drunkod/dim0/actions/runs/47554317577/job/145780946664). Resulting main tree at that merge exactly matched the qualified candidate. #227 also merged with 72/72.

Original [#60](https://github.com/drunkod/dim0/issues/60) M0/M1 acceptance:
- Explicit per-board/tab feature-flagged observation, embedded default, history/draft/return, submission guards, honest unavailable status: [Wave80](../wave80/acceptance.md), [Wave81](../wave81/acceptance.md), [Wave93](../wave93/acceptance.md).
- Real independent Editor OAuth create/update, EN/RU desktop and narrow coverage: [Wave94](../wave94/acceptance.md) (RU), [Wave81](../wave81/acceptance.md) (EN); exact canonical ID/version/writer, scoped no-store snapshots, no private payloads, zero exit polls.
- Denial, foreign board, unauthorized reader, manual edits, stale/out-of-order and restart: [Wave81](../wave81/acceptance.md), [Wave82](../wave82/acceptance.md).
- Actual external overlap 1/2/1/0 with manual third-note edit and quiet control: [Wave99](../wave99/acceptance.md), [checklist](../wave99/activity-checklist.md), #225 merge 3de12e92985980bd9f1793edffcb3e70d4af8342.
- Combined visible disconnect/drain/reconnect: [Wave100](../wave100/acceptance.md), actual admitted write commits while acknowledgement held, pending disconnect waits, old grant denies new calls, release settles then confirms revoke, old grant remains denied, explicit fresh grant reads exactly the one v1 row, observed 1 -> 0, no later false activity, draft retained, no exit polls. Dedicated hosted job now successful on exact merged head.

Close the original two-tool M0/M1 single-process local web experiment. Flags remain opt-in. M2, multi-worker aggregation, patch/delete/format/applet/catalog/typed record instrumentation and broader native/external capability parity are not delivered by this closure. #57 and #59 remain open, no live model inference claimed. No duplicate test runs. Integrator alone posts this evidence and closes the issue.
