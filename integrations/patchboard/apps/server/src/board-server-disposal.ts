type Cleanup = () => void | PromiseLike<void>;

/** Both resources belong to the same already-created server. Close in the
 * established order and share the first disposal outcome with every caller. */
export function createBoardServerDisposal(closeJazz: Cleanup, closeHttp: Cleanup): () => Promise<void> {
  let closing: Promise<void> | undefined;
  return () => (closing ??= Promise.resolve().then(async () => {
    let firstFailure: { error: unknown } | undefined;
    try {
      await closeJazz();
    } catch (error) {
      firstFailure = { error };
    }
    try {
      await closeHttp();
    } catch (error) {
      if (!firstFailure) throw error;
    }
    if (firstFailure) throw firstFailure.error;
  }));
}
