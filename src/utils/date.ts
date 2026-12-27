export const DAYS_IN_MONTH: readonly number[] = Object.freeze([31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);

export const MS_PER_SECOND = 1_000;
export const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;

/** Largest timestamp in milliseconds since 1970-01-01T00:00:00Z supported by Date, on either side of zero. */
export const MAX_TIMESTAMP_MS = 8.64e15;

/**
 * Checks whether `year` is a Gregorian leap year.
 *
 * @param {number} year - Full calendar year.
 * @returns {boolean} True when `year` is a leap year.
 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns the number of calendar days in one-based `month` (1 to 12) of `year`.
 *
 * @param {number} year - Full calendar year.
 * @param {number} month - One-based month (1 to 12).
 * @returns {number} Day count (28, 29, 30, or 31).
 */
export function getDaysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return DAYS_IN_MONTH[month - 1];
}

/**
 * Converts local date and time fields to UTC-encoded milliseconds, preserving years 0 to 99.
 *
 * @param {number} year - Full year.
 * @param {number} month - Zero-based month (0 to 11).
 * @param {number} day - Day of month.
 * @param {number} [hour=0] - Hour of day.
 * @param {number} [minute=0] - Minute of hour.
 * @param {number} [second=0] - Second of minute.
 * @param {number} [millisecond=0] - Millisecond of second.
 * @returns {number} Local timestamp in milliseconds, or `NaN` if outside the Date range.
 */
export function toLocalTimestamp(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): number {
  const ms = Date.UTC(year, month, day, hour, minute, second, millisecond);
  if (year >= 0 && year < 100) {
    return new Date(ms).setUTCFullYear(year, month, day);
  }
  return ms;
}
