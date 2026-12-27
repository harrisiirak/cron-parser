/**
 * Joins items into an English list: `A`, `A and B`, or `A, B, and C`.
 *
 * @param {readonly string[]} items - Items in the order they are listed.
 * @returns {string} The joined list, or an empty string when there are no items.
 */
export function joinList(items: readonly string[]): string {
  if (items.length <= 2) {
    return items.join(' and ');
  }
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/**
 * Adds the English ordinal ending to a number, such as `1st`, `12th`, or `22nd`.
 *
 * @param {number} value - Positive number, normally whole. A fraction gets `th`.
 * @returns {string} The number with its ending.
 */
export function toOrdinal(value: number): string {
  const lastTwoDigits = value % 100;
  if (lastTwoDigits >= 11 && lastTwoDigits <= 13) {
    return `${value}th`;
  }
  switch (value % 10) {
    case 1:
      return `${value}st`;
    case 2:
      return `${value}nd`;
    case 3:
      return `${value}rd`;
    default:
      return `${value}th`;
  }
}
