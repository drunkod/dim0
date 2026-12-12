import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

// A cold Jazz reopen can take longer than 15s on a busy Mac. This deadline
// bounds test coordination only. The grant's own timeouts run independently.
export async function waitForGrantWorker(probe, label) {
  const deadline = performance.now() + 45_000;
  do {
    try {
      const result = await probe();
      if (result !== undefined) return result;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await sleep(20);
  } while (performance.now() < deadline);
  throw new Error("WORKER_BARRIER_TIMEOUT:" + label);
}

/** A worker can exit immediately after publishing its last marker. */
export function readWorkerMarker(path, child, label) {
  return waitForGrantWorker(async () => {
    const exited = child.exitCode !== null || child.signalCode !== null;
    try {
      return JSON.parse(await readFile(path, "utf8"));
    } catch (error) {
      if (exited && error.code === "ENOENT") {
        throw new Error("Worker exited before " + label + ": " + (child.signalCode ?? child.exitCode));
      }
      throw error;
    }
  }, label);
}
