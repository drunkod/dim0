/** Preserve a valid old unquoted canvas layer ID before JSON number coercion can lose its digits. */
export function legacyPlainNumericLayerId(values: readonly string[]): string | null {
  const value = values[0]
  return values.length === 1 && value.length === 32 && /^[0-9]{32}$/.test(value) ? value : null
}
