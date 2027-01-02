/**
 * Tells whether a value is a plain object, such as `{ a: 1 }`. Arrays, dates, maps and class instances are not.
 *
 * @param {unknown} value - Value to check.
 * @returns {boolean} `true` for a plain object.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  // The prototype of a plain object is the last one, also when the object comes from another context
  const prototype = Object.getPrototypeOf(value) as object | null;
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}
