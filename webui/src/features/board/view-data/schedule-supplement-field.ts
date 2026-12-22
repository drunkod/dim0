/** Independent of arbitrary Markdown: blank text never means remove a saved field. */
export const scheduleSupplementLimit = 512
export function validScheduleSupplement(value: unknown): value is string {
  return typeof value === "string" && value.length <= scheduleSupplementLimit && value.trim().length > 0
}

export function readScheduleSupplement(container: unknown): string | undefined {
  if (typeof container !== "object" || container === null || Array.isArray(container) ||
      Object.keys(container).length !== 1 || !Object.hasOwn(container, "optionalDescription")) return undefined
  const value = (container as Record<string, unknown>).optionalDescription
  return validScheduleSupplement(value) ? value : undefined
}
