// Test-only, non-durable reference model. Do not mount as a server endpoint.
import { validateAnalyzerLaunch } from "../../src/analyzer-release-policy.js";

type LaunchArgs = Parameters<typeof validateAnalyzerLaunch>;
type Admission = NonNullable<ReturnType<typeof validateAnalyzerLaunch>>;
type LaunchResult =
  | { status: "completed"; result: string }
  | { status: "denied" | "in-flight" | "unknown" };
type Reservation = { fingerprint: string; outcome: Exclude<LaunchResult, { status: "denied" }> };

function fingerprint(admission: Admission): string {
  return JSON.stringify([
    admission.actorId, admission.tenantId, admission.boardId, admission.sourceId,
    admission.revision, admission.mode, admission.requestId,
  ]);
}

export function createAnalyzerReleaseStub(dispatch: (admission: Admission) => Promise<string> | string) {
  // IDs are unique in this fixture instance. The full tuple is checked on reuse.
  const reservations = new Map<string, Reservation>();

  return {
    async launch(...args: LaunchArgs): Promise<LaunchResult> {
      // Re-evaluate the *current* trusted snapshot on every call, before reading
      // any reservation. A revoked actor cannot use retry as a read channel.
      const admission = args.every((value) => value != null) ? validateAnalyzerLaunch(...args) : null;
      if (!admission) return { status: "denied" };

      const frozen = Object.freeze({ ...admission });
      const digest = fingerprint(frozen);
      const previous = reservations.get(frozen.requestId);
      if (previous) {
        if (previous.fingerprint !== digest) return { status: "denied" };
        // Do not hand out mutable reference to reservation state.
        return { ...previous.outcome };
      }

      // No await or external call before reserve. This includes synchronous
      // re-entry from the fixed dispatch callback.
      const entry: Reservation = { fingerprint: digest, outcome: { status: "in-flight" } };
      reservations.set(frozen.requestId, entry);
      try {
        const result = await dispatch(frozen);
        entry.outcome = typeof result === "string" ? { status: "completed", result } : { status: "unknown" };
      } catch {
        // A dispatcher error does not prove that the work never took place.
        entry.outcome = { status: "unknown" };
      }
      return { ...entry.outcome };
    },
  };
}
