/** Check a previously consumed permit at the point of dispatch, not at the start
 * of an asynchronous preparation. Nothing here issues or renews consent. */
export function beginRestrictedAnalyzerDispatch<T>(
  signal: AbortSignal, expires: number, start: () => Promise<T>,
) {
  if (signal.aborted) return { error: "REQUEST_CANCELLED", status: 409 } as const;
  if (!Number.isSafeInteger(expires) || expires <= Date.now()) {
    return { error: "ONE_TIME_CONSENT_REQUIRED", status: 403 } as const;
  }
  return { result: start() } as const;
}
