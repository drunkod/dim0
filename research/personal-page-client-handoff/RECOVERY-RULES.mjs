// Synthetic fixture only: "rules.mode" is NOT a native DIM0/Jazz schema.
const modes = new Set(["queue", "reverse"]);
const actionId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const held = Symbol("held fixture rules edit");

const isObject = (value) => value !== null && typeof value === "object" &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const isData = (descriptor) => descriptor?.enumerable && Object.hasOwn(descriptor, "value");

function copyJson(value, ancestors = new Set()) {
  if (value === null || typeof value === "boolean" || typeof value === "string" ||
      (typeof value === "number" && Number.isFinite(value))) return value;
  const array = Array.isArray(value);
  if (!(array ? Object.getPrototypeOf(value) === Array.prototype : isObject(value)) ||
      ancestors.has(value)) throw new TypeError("Expected plain JSON rules");
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const keys = Reflect.ownKeys(descriptors).filter((key) => !array || key !== "length");
  if (keys.some((key) => typeof key !== "string" || !isData(descriptors[key])) ||
      (array && (keys.length !== value.length || keys.some((key, index) => key !== String(index))))) {
    throw new TypeError("Expected plain JSON rules");
  }
  ancestors.add(value);
  const entries = keys.map((key) => [key, copyJson(descriptors[key].value, ancestors)]);
  ancestors.delete(value);
  return Object.freeze(array ? entries.map(([, item]) => item) : Object.fromEntries(entries));
}

/** Start a NEW explicit action from a fresh, authorized full synthetic snapshot. */
export function startRulesEdit(authorizedSnapshot, nextMode, requestId) {
  if (!isObject(authorizedSnapshot)) throw new TypeError("Expected authorized fixture snapshot");
  const version = Object.getOwnPropertyDescriptor(authorizedSnapshot, "version");
  const rules = Object.getOwnPropertyDescriptor(authorizedSnapshot, "rules");
  if (!isData(version) || !Number.isSafeInteger(version.value) || version.value < 0 ||
      version.value === Number.MAX_SAFE_INTEGER || !isData(rules) || !isObject(rules.value)) {
    throw new TypeError("Invalid fixture snapshot");
  }
  const oldMode = Object.getOwnPropertyDescriptor(rules.value, "mode");
  if (!isData(oldMode) || !modes.has(oldMode.value) || !modes.has(nextMode)) {
    throw new TypeError("Unknown fixture personal projection");
  }
  if (typeof requestId !== "string" || requestId.length !== 36 || !actionId.test(requestId)) {
    throw new TypeError("Invalid fixture action ID");
  }
  const command = {
    requestId, expectedVersion: version.value,
    rules: Object.freeze({ ...copyJson(rules.value), mode: nextMode }),
  };
  Object.defineProperty(command, held, { value: true });
  return Object.freeze(command);
}

/** Retry an UNKNOWN outcome: reuse precisely the held command, not a read snapshot. */
export function retryRulesEdit(heldCommand) {
  if (Object.getOwnPropertyDescriptor(heldCommand ?? {}, held)?.value !== true) {
    throw new TypeError("Expected held fixture rules command");
  }
  return heldCommand;
}
