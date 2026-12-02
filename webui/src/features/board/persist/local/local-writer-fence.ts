/** Hold a per-board Web Lock for the full lifetime of a writable local canvas. */
export async function acquireLocalBoardWriter(boardId: string): Promise<{ release: () => void } | null> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks
  if (!locks) return null
  let releaseLock!: () => void
  let resolveAcquired!: (value: { release: () => void } | null) => void
  const acquired = new Promise<{ release: () => void } | null>((resolve) => { resolveAcquired = resolve })
  const hold = new Promise<void>((resolve) => { releaseLock = resolve })
  void locks.request(`dim0-local-board:${boardId}`, { mode: "shared" }, async () => {
    let released = false
    const release = () => { if (!released) { released = true; releaseLock() } }
    resolveAcquired({ release })
    await hold
  }).catch(() => resolveAcquired(null))
  return acquired
}


/** Fail promotion unless this tab can exclusively fence every local writer. */
export async function withExclusiveLocalBoardWriter<T>(boardId: string, run: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks) {
    throw new Error("This browser cannot safely promote the local board: Web Locks are unavailable. Open it in a supported browser and try again.")
  }
  return navigator.locks.request(`dim0-local-board:${boardId}`, { mode: "exclusive", ifAvailable: true }, async (lock) => {
    if (!lock) throw new Error("This local board is open in another tab. Close it there and retry promotion.")
    return run()
  })
}
