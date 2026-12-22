/** Synthetic in-memory adapter. Inject only into createPageJazzClient for tests; not a native transport. */
export function createExamplePorts(seeds) {
  const key = ({ accountId, boardId, pageId }) => JSON.stringify([accountId, boardId, pageId]);
  const rows = new Map(seeds.map(({ scope, snapshot }) => [key(scope), {
    scope, snapshot: structuredClone(snapshot), receipts: new Map(), watches: new Set(), allowed: true,
  }]));
  const calls = [];
  const find = (scope) => {
    const row = rows.get(key(scope));
    if (!row) throw Error('PAGE_SCOPE_MISMATCH');
    return row;
  };
  function openPort(scope) {
    const row = find(scope);
    return {
      canPersonalize: () => row.allowed,
      async readOwnPage(emit, expectedEpoch) {
        calls.push({ kind: 'read', scope, expectedEpoch });
        if (expectedEpoch !== undefined && expectedEpoch !== row.snapshot.membershipEpoch)
          throw Error('PAGE_MEMBERSHIP_CHANGED');
        emit(structuredClone(row.snapshot));
      },
      async saveOwnPage(command, ack) {
        calls.push({ kind: 'save', scope, command });
        if (!row.allowed) throw Error('PAGE_ADMISSION_ENDED');
        const c = command;
        const prior = row.receipts.get(c.requestId);
        const fingerprint = JSON.stringify([
          c.membershipEpoch, c.requestId, c.expectedVersion, c.rules.hideOptionalDescription, c.rules.meetingPlace,
        ]);
        let outcome;
        if (c.membershipEpoch !== row.snapshot.membershipEpoch) throw Error('PAGE_MEMBERSHIP_CHANGED');
        else if (prior) {
          if (prior.fingerprint !== fingerprint) throw Error('PAGE_REQUEST_ID_CONFLICT');
          const { membershipEpoch, requestId, version, changed } = prior;
          outcome = { snapshot: row.snapshot, receipt: { membershipEpoch, requestId, version, changed }, replay: true };
        } else {
          if (c.expectedVersion !== row.snapshot.version) throw Error('PAGE_STALE_VERSION');
          const changed = c.rules.meetingPlace !== row.snapshot.rules.meetingPlace
            || c.rules.hideOptionalDescription !== row.snapshot.rules.hideOptionalDescription;
          const version = c.expectedVersion + Number(changed);
          outcome = { snapshot: { membershipEpoch: c.membershipEpoch, version, rules: c.rules },
            receipt: { membershipEpoch: c.membershipEpoch, requestId: c.requestId, version, changed }, replay: false };
        }
        row.snapshot = structuredClone(outcome.snapshot);
        if (!outcome.replay) {
          row.receipts.set(c.requestId, { ...scope, ...outcome.receipt, fingerprint });
          if (outcome.receipt.changed) for (const watcher of row.watches) watcher.wake();
        }
        ack(structuredClone(outcome.receipt));
      },
      async watchOwnPage(signal, wake, end) {
        calls.push({ kind: 'watch', scope });
        const watcher = { wake, close };
        function close() {
          if (!row.watches.delete(watcher)) return;
          signal.removeEventListener('abort', close);
          end();
        }
        if (signal.aborted) { end(); return close; }
        row.watches.add(watcher);
        signal.addEventListener('abort', close, { once: true });
        return close;
      },
    };
  }
  return {
    calls, openPort,
    end(scope) { for (const watcher of [...find(scope).watches]) watcher.close(); },
    replaceMembership(scope, snapshot) {
      const row = find(scope);
      row.snapshot = structuredClone(snapshot);
      row.receipts.clear();
      for (const watcher of [...row.watches]) watcher.close();
    },
  };
}
