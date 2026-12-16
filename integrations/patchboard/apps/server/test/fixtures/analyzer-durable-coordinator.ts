// Unmounted test fixture. No HTTP, resolver, paid executor, or production ledger.
import {
  decideAdmission, requestFingerprint, scopeKey,
  type AdmissionLedger, type AdmissionProof,
} from "../../src/analyzer-durable-admission.ts";
import {
  validateAnalyzerLaunch,
  type AnalyzerAdmission, type AnalyzerConfirmation, type AnalyzerScope, type AnalyzerSource,
} from "../../src/analyzer-release-policy.ts";

type MaybeAsync<T> = T | Promise<T>;
type Snapshot = { scope: AnalyzerScope; source: AnalyzerSource };
type Outcome =
  | { status: "completed"; receipt: object }
  | { status: "denied" | "uncertain" | "missing" };
type Phase = "before-claim" | "after-claim" | "after-dispatch" | "after-commit" | "after-complete";

type Dependencies = {
  ledger: AdmissionLedger;
  snapshot(): MaybeAsync<Snapshot | null>;
  dispatch(admitted: AnalyzerAdmission): MaybeAsync<string>;
  receipts: {
    commit(admitted: AnalyzerAdmission, fingerprint: string, result: string): MaybeAsync<unknown>;
    // Trusted adapter checks configured board, actor, request, prepared digest and
    // artifact integrity in the existing store. No proof from a request or cache.
    read(admitted: AnalyzerAdmission, fingerprint: string): MaybeAsync<AdmissionProof | null>;
  };
  checkpoint?(phase: Phase): MaybeAsync<void>;
};

function matchesReceipt(receipt: object, admitted: AnalyzerAdmission) {
  return receipt !== null && typeof receipt === "object" && !Array.isArray(receipt)
    && "requestId" in receipt && receipt.requestId === admitted.requestId
    && "runId" in receipt && typeof receipt.runId === "string" && receipt.runId.trim() !== ""
    && "executionId" in receipt && typeof receipt.executionId === "string" && receipt.executionId.trim() !== "";
}

export function createDurableAnalyzerCoordinator({
  ledger, snapshot, dispatch, receipts, checkpoint,
}: Dependencies) {
  async function run(input: AnalyzerConfirmation | null, launch: boolean): Promise<Outcome> {
    if (!input) return { status: "denied" };
    // Capture scalar fields before any asynchronous boundary, including the first snapshot.
    const confirmation = Object.freeze({ ...input });
    if ("method" in confirmation && confirmation.method !== "analyzer.launch") {
      return { status: "denied" };
    }
    async function current() {
      try {
        const fresh = await snapshot();
        return fresh?.scope && fresh.source
          ? validateAnalyzerLaunch(fresh.scope, fresh.source, confirmation) : null;
      } catch {
        // Unavailable authority is not permission, even on a previously completed slot.
        return null;
      }
    }
    const admitted = await current();
    if (!admitted) return { status: "denied" };

    const key = scopeKey(admitted);
    const fingerprint = requestFingerprint(admitted);
    if (launch) {
      if (checkpoint) {
        await checkpoint("before-claim");
        if (!await current()) return { status: "denied" };
      }
      const claim = ledger.claim(key, fingerprint);
      const action = decideAdmission(claim, key, fingerprint, true);
      if (action === "denied") return { status: "denied" };
      if (action === "dispatch") {
        // Only a freshly committed winner can get here. No expiry or retry of
        // a previous reservation, even when the process stopped before dispatch.
        await checkpoint?.("after-claim");
        if (!await current()) return { status: "denied" };
        let result: string;
        try {
          result = await dispatch(admitted);
        } catch {
          return { status: await current() ? "uncertain" : "denied" };
        }
        await checkpoint?.("after-dispatch");
        if (!await current()) return { status: "denied" };
        if (typeof result !== "string") return { status: "uncertain" };
        try {
          // A successful return (or a lost ACK) isn't proof for this caller.
          await receipts.commit(admitted, fingerprint, result);
        } catch {
          return { status: await current() ? "uncertain" : "denied" };
        }
        await checkpoint?.("after-commit");
      }
    }

    // Recovery never admits a new request. Even a completed ledger entry
    // needs live, independently verified publication evidence for this actor.
    if (!await current()) return { status: "denied" };
    const row = ledger.get(key);
    if (!row) return { status: launch ? "uncertain" : "missing" };
    if (decideAdmission({ won: false, row }, key, fingerprint, true) === "denied") {
      return { status: "denied" };
    }
    let proof: AdmissionProof | null;
    try {
      proof = structuredClone(await receipts.read(admitted, fingerprint));
    } catch {
      return { status: await current() ? "uncertain" : "denied" };
    }
    if (!await current()) return { status: "denied" };
    if (!proof) return { status: "uncertain" };
    if (!matchesReceipt(proof.receipt, admitted)) return { status: "denied" };
    const decision = decideAdmission({ won: false, row }, key, fingerprint, true, proof);
    if (decision !== "completed") return { status: decision === "denied" ? "denied" : "uncertain" };

    if (row.state === "claimed" && ledger.complete(key, fingerprint, proof.receipt)) {
      await checkpoint?.("after-complete");
      if (!await current()) return { status: "denied" };
    }
    // A concurrent recovery can win the completion CAS. Compare that winner
    // against this independent proof before releasing anything.
    const final = ledger.get(key);
    if (final?.state !== "completed") return { status: "uncertain" };
    if (decideAdmission({ won: false, row: final }, key, fingerprint, true, proof) !== "completed") {
      return { status: "denied" };
    }
    return { status: "completed", receipt: structuredClone(proof.receipt) };
  }

  return {
    launch: (confirmation: AnalyzerConfirmation | null) => run(confirmation, true),
    recover: (confirmation: AnalyzerConfirmation | null) => run(confirmation, false),
  };
}
