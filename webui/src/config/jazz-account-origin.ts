/** Passive probes share the Jazz auth client's HTTP(S) requirement.
 * A packaged tauri:// origin serves local assets, not an account API. */
export function canProbeJazzAccount(protocol = window.location.protocol): boolean {
  return protocol === "https:" || protocol === "http:"
}
